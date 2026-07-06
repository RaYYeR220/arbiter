import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import type { PositionAccount } from "@arbiter/sdk";
import { useArbiter } from "../lib/arbiter";
import { useMarkets, type MarketRow } from "../lib/markets";
import { useToast } from "../lib/toast";
import { Crest } from "../components/Crest";
import { fmt, fmtShares, fromUnits, toBig, truncate, explorer } from "../lib/format";

interface Holding {
  row: MarketRow;
  yes: bigint;
  no: bigint;
  /** estimated USD value of the position */
  value: number;
  claimable: boolean;
}

// Position account layout: 8 disc + market(32) + owner(32) -> owner at offset 40.
const OWNER_OFFSET = 40;

export function Portfolio() {
  const { client, wallet, connected, epoch, refresh } = useArbiter();
  const { setVisible } = useWalletModal();
  const { rows } = useMarkets();
  const toast = useToast();
  const [holdings, setHoldings] = useState<Holding[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!wallet || !rows) {
      setHoldings(null);
      return;
    }
    const byMarket = new Map(rows.map((r) => [r.address.toBase58(), r]));
    try {
      const positions = await client.program.account.position.all([
        { memcmp: { offset: OWNER_OFFSET, bytes: wallet.toBase58() } },
      ]);
      const list: Holding[] = [];
      for (const p of positions) {
        const acc = p.account as unknown as PositionAccount;
        const row = byMarket.get(acc.market.toBase58());
        if (!row) continue;
        const yes = toBig(acc.yesShares);
        const no = toBig(acc.noShares);
        if (yes === 0n && no === 0n) continue;
        let value: number;
        let claimable = false;
        if (row.status === "resolved") {
          const winning = row.outcomeYes ? yes : no;
          value = fromUnits(winning); // $1 per winning share
          claimable = winning > 0n;
        } else {
          value = fromUnits(yes) * row.prices.yes + fromUnits(no) * row.prices.no;
        }
        list.push({ row, yes, no, value, claimable });
      }
      list.sort((a, b) => b.value - a.value);
      setHoldings(list);
    } catch (e) {
      toast((e as Error).message.slice(0, 120), "err");
      setHoldings([]);
    }
  }, [client, wallet, rows, toast]);

  useEffect(() => {
    void load();
  }, [load, epoch]);

  async function claim(row: MarketRow) {
    setBusy(row.address.toBase58());
    try {
      const sig = await client.claim(row.address);
      toast(`Claimed — ${truncate(sig, 8, 8)} ↗`);
      window.open(explorer(sig, "tx"), "_blank", "noopener");
      refresh();
    } catch (e) {
      const m = (e as Error).message ?? String(e);
      toast(/rejected/i.test(m) ? "Transaction rejected" : m.slice(0, 120), "err");
    } finally {
      setBusy(null);
    }
  }

  if (!connected) {
    return (
      <>
        <div className="page-head">
          <div>
            <h1>
              Your <span>portfolio</span>
            </h1>
            <p className="sub">Connect a wallet to see your positions and claim winnings.</p>
          </div>
        </div>
        <div className="empty">
          <div className="big">Wallet not connected</div>
          <p>
            <button className="btn-primary" onClick={() => setVisible(true)}>
              Connect wallet
            </button>
          </p>
        </div>
      </>
    );
  }

  const totalValue = holdings?.reduce((s, h) => s + h.value, 0) ?? 0;
  const claimableCount = holdings?.filter((h) => h.claimable).length ?? 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Your <span>portfolio</span>
          </h1>
          <p className="sub">Positions across every Arbiter market. Winning shares redeem for $1.00 each.</p>
        </div>
      </div>

      <div className="pf-summary">
        <div className="pf-stat">
          <div className="k">Open positions</div>
          <div className="v">{holdings ? holdings.length : "—"}</div>
        </div>
        <div className="pf-stat">
          <div className="k">Est. value</div>
          <div className="v g">${fmt(totalValue, 2)}</div>
        </div>
        <div className="pf-stat">
          <div className="k">Claimable</div>
          <div className="v">{claimableCount}</div>
        </div>
      </div>

      {!holdings && (
        <div className="pf-list">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skel" style={{ height: 74 }} />
          ))}
        </div>
      )}

      {holdings && holdings.length === 0 && (
        <div className="empty">
          <div className="big">No positions yet</div>
          <p>
            <Link to="/" style={{ color: "var(--green-2)" }}>
              Browse markets →
            </Link>
          </p>
        </div>
      )}

      {holdings && holdings.length > 0 && (
        <div className="pf-list">
          {holdings.map((h) => (
            <div key={h.row.address.toBase58()} className="pf-row">
              <Link to={`/market/${h.row.address.toBase58()}`} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <Crest code={h.row.view.subjectCode} colors={h.row.view.subjectColor} sm />
                <span className="q">{h.row.view.title}</span>
              </Link>
              <div className="hold">
                {h.yes > 0n && <span className="yes">{fmtShares(h.yes, 0)} YES</span>}
                {h.no > 0n && <span className="no">{fmtShares(h.no, 0)} NO</span>}
              </div>
              <div className="val">${fmt(h.value, 2)}</div>
              <div>
                {h.claimable ? (
                  <button className="btn-ghost" disabled={busy === h.row.address.toBase58()} onClick={() => claim(h.row)}>
                    {busy === h.row.address.toBase58() ? "…" : "Claim"}
                  </button>
                ) : h.row.status === "resolved" ? (
                  <span className="chip r">Lost</span>
                ) : (
                  <span className="chip g">Open</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
