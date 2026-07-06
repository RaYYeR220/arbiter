import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Side, previewBuy, previewSell, type PositionAccount } from "@arbiter/sdk";
import type { MarketRow } from "../lib/markets";
import { useArbiter } from "../lib/arbiter";
import { useToast } from "../lib/toast";
import { useTokenBalance } from "../lib/markets";
import { fmt, fmtShares, fromUnits, toBig, toUnits, fmtUsd, explorer, truncate } from "../lib/format";

type Mode = "buy" | "sell";
type SideStr = "yes" | "no";
const SLIPPAGE_BPS = 100; // 1%

export function TradePanel({
  row,
  position,
  onDone,
}: {
  row: MarketRow;
  position: PositionAccount | null;
  onDone: () => void;
}) {
  const { client, connected, config } = useArbiter();
  const { setVisible } = useWalletModal();
  const toast = useToast();
  const { balance } = useTokenBalance(row.account.collateralMint);

  const [mode, setMode] = useState<Mode>("buy");
  const [side, setSide] = useState<SideStr>("yes");
  const [amount, setAmount] = useState("100");
  const [busy, setBusy] = useState(false);

  const reserveYes = toBig(row.account.reserveYes);
  const reserveNo = toBig(row.account.reserveNo);
  const feeBps = row.account.feeBps;
  const isUsdc = row.account.collateralMint.equals(config.usdcMint);
  const tok = isUsdc ? "USDC" : "TOKEN";

  const holdings = useMemo(() => {
    if (!position) return { yes: 0n, no: 0n };
    return { yes: toBig(position.yesShares), no: toBig(position.noShares) };
  }, [position]);

  const preview = useMemo(() => {
    const n = parseFloat(amount);
    if (!isFinite(n) || n <= 0) return null;
    if (mode === "buy") {
      return previewBuy(toUnits(amount), side, reserveYes, reserveNo, feeBps, SLIPPAGE_BPS);
    }
    return previewSell(toUnits(amount), side, reserveYes, reserveNo, feeBps, SLIPPAGE_BPS);
  }, [amount, mode, side, reserveYes, reserveNo, feeBps]);

  const price = side === "yes" ? row.prices.yes : row.prices.no;
  const impact = preview ? Math.abs(preview.spotAfter - price) / Math.max(price, 1e-6) : 0;

  const chips: { label: string; value: number }[] =
    mode === "buy"
      ? [
          { label: "$25", value: 25 },
          { label: "$100", value: 100 },
          { label: "$500", value: 500 },
          { label: "Max", value: balance ? fromUnits(balance) : 0 },
        ]
      : [
          { label: "25%", value: fromUnits(holdings[side]) * 0.25 },
          { label: "50%", value: fromUnits(holdings[side]) * 0.5 },
          { label: "Max", value: fromUnits(holdings[side]) },
        ];

  async function submit() {
    if (!connected) {
      setVisible(true);
      return;
    }
    if (!preview) {
      toast("Enter an amount first", "amber");
      return;
    }
    setBusy(true);
    try {
      const sideArg = side === "yes" ? Side.yes() : Side.no();
      const sig =
        mode === "buy"
          ? await client.buy(row.address, sideArg, toUnits(amount), preview.bound)
          : await client.sell(row.address, sideArg, toUnits(amount), preview.bound);
      toast(`${mode === "buy" ? "Bought" : "Sold"} ${side.toUpperCase()} — ${truncate(sig, 8, 8)} ↗`);
      window.open(explorer(sig, "tx"), "_blank", "noopener");
      onDone();
    } catch (e) {
      toast(parseErr(e), "err");
    } finally {
      setBusy(false);
    }
  }

  if (row.status === "resolved") {
    const youWon = row.outcomeYes ? holdings.yes > 0n : holdings.no > 0n;
    return (
      <aside className="trade">
        <div className="trade-card">
          <div className="trade-body">
            <div className="status-pill resolved" style={{ marginBottom: 14 }}>
              RESOLVED · {row.outcomeYes ? "YES" : "NO"} ✓
            </div>
            <p className="fineprint" style={{ textAlign: "left", fontSize: 12 }}>
              This market settled trustlessly from an on-chain Merkle proof. Trading is closed.
              {youWon ? " You hold winning shares." : ""}
            </p>
            <Link to="/portfolio" className="btn-primary trade-cta" style={{ display: "block", textAlign: "center", textDecoration: "none", marginTop: 16 }}>
              {youWon ? "Claim winnings →" : "View portfolio →"}
            </Link>
          </div>
        </div>
      </aside>
    );
  }

  const fmtAmt = (v: number) => (mode === "buy" ? fmt(v, 0) : fmt(v, 2));

  return (
    <aside className="trade">
      <div className="trade-card">
        <div className="tabs">
          {(["buy", "sell"] as Mode[]).map((m) => (
            <button key={m} className={"tab" + (mode === m ? " on" : "")} onClick={() => { setMode(m); setAmount(m === "buy" ? "100" : "0"); }}>
              {m}
            </button>
          ))}
        </div>
        <div className="trade-body">
          <div className="side-toggle">
            {(["yes", "no"] as SideStr[]).map((s) => (
              <div key={s} className={`st-btn ${s}${side === s ? " sel" : ""}`} onClick={() => setSide(s)}>
                <div className="nm">{s.toUpperCase()}</div>
                <div className="pr">{Math.round((s === "yes" ? row.prices.yes : row.prices.no) * 100)}¢</div>
                <div className="ip">{Math.round((s === "yes" ? row.prices.yes : row.prices.no) * 100)}% implied</div>
              </div>
            ))}
          </div>

          <div className="field-lbl">
            <span>{mode === "buy" ? "You pay" : "You sell"}</span>
            <span className="bal">
              {mode === "buy"
                ? `Balance ${balance != null ? fmt(fromUnits(balance), 2) : "—"} ${tok}`
                : `Holdings ${fmtShares(holdings[side], 0)} ${side.toUpperCase()}`}
            </span>
          </div>
          <div className="amount">
            <span className="usd">{mode === "buy" ? "$" : "◷"}</span>
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              onFocus={(e) => e.target.select()}
              placeholder="0"
            />
            <span className="tok">
              {mode === "buy" && <span className="c">$</span>}
              {mode === "buy" ? tok : `${side.toUpperCase()} sh`}
            </span>
          </div>
          <div className="chips">
            {chips.map((c) => (
              <div key={c.label} className="chip-amt" onClick={() => setAmount(fmtAmt(c.value).replace(/,/g, ""))}>
                {c.label}
              </div>
            ))}
          </div>

          <div className="readout">
            {mode === "buy" ? (
              <>
                <div className="ro-row">
                  <span className="l">Estimated shares</span>
                  <span className="v">{preview ? `${fmtShares(preview.out)} ${side.toUpperCase()}` : "—"}</span>
                </div>
                <div className="ro-row">
                  <span className="l">Avg price</span>
                  <span className="v">{preview ? preview.avgPrice.toFixed(3) : "—"} <span className="sub">/ share</span></span>
                </div>
                <div className="ro-row hi">
                  <span className="l">Payout if {side.toUpperCase()} wins</span>
                  <span className="v">{preview ? fmtUsd(preview.out, { cents: true }) : "—"}</span>
                </div>
                <div className="ro-row">
                  <span className="l">Potential profit</span>
                  <span className="v">
                    {preview
                      ? (() => {
                          const p = fromUnits(preview.out) - (parseFloat(amount) || 0);
                          return `${p >= 0 ? "+" : "−"}$${fmt(Math.abs(p), 2)} `;
                        })()
                      : "—"}
                    {preview && parseFloat(amount) ? (
                      <span className="sub">
                        ({fromUnits(preview.out) - parseFloat(amount) >= 0 ? "+" : ""}
                        {(((fromUnits(preview.out) - parseFloat(amount)) / parseFloat(amount)) * 100).toFixed(1)}%)
                      </span>
                    ) : null}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="ro-row">
                  <span className="l">You sell</span>
                  <span className="v">{preview ? `${fmtShares(toUnits(amount), 0)} ${side.toUpperCase()}` : "—"}</span>
                </div>
                <div className="ro-row">
                  <span className="l">Avg fill</span>
                  <span className="v">{preview ? preview.avgPrice.toFixed(3) : "—"} <span className="sub">/ share</span></span>
                </div>
                <div className="ro-row hi">
                  <span className="l">You receive</span>
                  <span className="v">{preview ? fmtUsd(preview.out, { cents: true }) : "—"}</span>
                </div>
              </>
            )}
          </div>

          <button
            className={"btn-primary trade-cta" + (side === "no" ? " no" : "")}
            disabled={busy || (connected && !preview)}
            onClick={submit}
          >
            {busy ? "Confirm in wallet…" : !connected ? "Connect wallet" : `${mode === "buy" ? "Buy" : "Sell"} ${side.toUpperCase()}`}
          </button>

          <div className="slip-hint">
            <span>⚙ Max slippage 1.0%</span>·
            <span className="ok">~{(impact * 100).toFixed(2)}% price impact</span>
          </div>
          <div className="fineprint">
            Non-custodial · trades execute against the on-chain <b>constant-product AMM</b>.<br />
            Each share redeems for <b>$1.00</b> if its side wins, <b>$0.00</b> if it loses.
          </div>
        </div>
      </div>
    </aside>
  );
}

function parseErr(e: unknown): string {
  const msg = (e as Error)?.message ?? String(e);
  if (/0x6/.test(msg) && /slippage|6009/i.test(msg)) return "Slippage exceeded — try again";
  if (/insufficient|0x1\b/i.test(msg)) return "Insufficient balance for this trade";
  if (/User rejected|rejected the request/i.test(msg)) return "Transaction rejected";
  return msg.length > 120 ? msg.slice(0, 117) + "…" : msg;
}
