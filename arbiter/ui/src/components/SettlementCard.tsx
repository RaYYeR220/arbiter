import { useState } from "react";
import { Link } from "react-router-dom";
import type { PositionAccount } from "@arbiter/sdk";
import type { MarketRow } from "../lib/markets";
import { useArbiter } from "../lib/arbiter";
import { useToast } from "../lib/toast";
import { copy, truncate, explorer, fmtTimeUTC, toBig } from "../lib/format";

export function SettlementCard({
  row,
  position,
  onDone,
}: {
  row: MarketRow;
  position: PositionAccount | null;
  onDone: () => void;
}) {
  const { connected, client } = useArbiter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const oracle = row.account.oracleProgram.toBase58();
  const resolveSec = Number(row.account.resolveTime.toString());
  const resolved = row.status === "resolved";
  const predicate = `${row.view.stat.label.toLowerCase().replace(/\s+/g, "_")}(${row.view.subjectCode}) ${
    row.view.isGt ? ">" : "<"
  } ${row.view.threshold}`;

  const winningShares = position
    ? row.outcomeYes
      ? toBig(position.yesShares)
      : toBig(position.noShares)
    : 0n;
  const canClaim = resolved && winningShares > 0n;

  async function claim() {
    if (!connected) {
      toast("Connect a wallet to claim", "amber");
      return;
    }
    setBusy(true);
    try {
      const sig = await client.claim(row.address);
      toast(`Claimed winnings — ${truncate(sig, 8, 8)} ↗`);
      window.open(explorer(sig, "tx"), "_blank", "noopener");
      onDone();
    } catch (e) {
      const m = (e as Error).message ?? String(e);
      toast(/rejected/i.test(m) ? "Transaction rejected" : m.slice(0, 120), "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settle">
      <div className="glowbar" />
      <div className="settle-in">
        <div className="settle-head">
          <div className="ti">
            <div className="ico">⛓</div>
            <div>
              <h3>Trustless Settlement</h3>
              <div className="sub">No human · no multisig · no dispute window — settlement is pure math.</div>
            </div>
          </div>
          {resolved ? (
            <div className="status-pill resolved">{row.outcomeYes ? "RESOLVED · YES ✓" : "RESOLVED · NO ✓"}</div>
          ) : (
            <div className="status-pill open">
              <span className="pulse" />
              OPEN
            </div>
          )}
        </div>

        <div className="settle-grid">
          <div className="sfield">
            <div className="sk">Oracle · TxLINE txoracle</div>
            <div className="sv">
              <span className="hl">{truncate(oracle)}</span>
              <button className="copy" title="Copy" onClick={() => { void copy(oracle); toast("Oracle address copied"); }}>
                ⧉
              </button>
            </div>
          </div>
          <div className="sfield">
            <div className="sk">On-chain predicate</div>
            <div className="sv">
              <span className="hl">{predicate}</span>
            </div>
          </div>
          <div className="sfield">
            <div className="sk">Resolution method</div>
            <div className="sv">
              On-chain <b style={{ color: "var(--ink)" }}>Merkle proof</b> @ full-time
            </div>
          </div>
          <div className="sfield">
            <div className="sk">{resolved ? "Resolved" : "Resolves at"}</div>
            <div className="sv">{fmtTimeUTC(resolveSec)}</div>
          </div>
        </div>

        <div className="settle-how">
          At full-time, <b>anyone</b> submits the official match stat with a{" "}
          <span className="k">cryptographic Merkle proof</span> rooted in the TxLINE sports oracle. The
          Solana program <b>verifies it on-chain</b> via a CPI into <span className="k">validate_stat</span> and
          flips this market to <b style={{ color: "var(--green)" }}>RESOLVED ✓</b> — winners redeem instantly. A
          wrong claim simply reverts. Permissionless, deterministic, unstoppable.
        </div>

        <div className="settle-actions">
          {canClaim ? (
            <button className="btn-ghost" disabled={busy} onClick={claim}>
              {busy ? "Confirm in wallet…" : "↓ Claim winnings"}
            </button>
          ) : (
            <Link className="btn-ghost" to="/oracle">
              ⛓ How settlement works
            </Link>
          )}
          {!resolved && (
            <span className="badge-dev" style={{ borderColor: "var(--green-dim)", color: "var(--green-2)", background: "rgba(61,220,132,.06)" }}>
              Auto-settles via keeper
            </span>
          )}
          <a className="verify-link" target="_blank" rel="noopener noreferrer" href={explorer(oracle)}>
            ↗ Verify oracle on Solana Explorer
          </a>
        </div>
      </div>
    </section>
  );
}
