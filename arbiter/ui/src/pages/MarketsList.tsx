import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useMarkets } from "../lib/markets";
import { MarketCard } from "../components/MarketCard";

type Filter = "all" | "open" | "resolved";

export function MarketsList() {
  const { rows, loading, error } = useMarkets();
  const [filter, setFilter] = useState<Filter>("all");

  const shown = useMemo(() => {
    if (!rows) return [];
    if (filter === "all") return rows;
    return rows.filter((r) => r.status === filter);
  }, [rows, filter]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Markets that <span>settle themselves</span>
          </h1>
          <p className="sub">
            Non-custodial World Cup prediction markets on Solana. Trade YES/NO on real match
            stats; every market resolves trustlessly from a cryptographic Merkle proof of the
            TxLINE on-chain oracle — no operator, no multisig, no dispute window.
          </p>
        </div>
        <Link to="/create" className="btn-primary" style={{ textDecoration: "none" }}>
          + Create market
        </Link>
      </div>

      <div className="filters">
        <div className="seg">
          {(["all", "open", "resolved"] as Filter[]).map((f) => (
            <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
        <span className="count">
          {loading ? "loading…" : `${shown.length} market${shown.length === 1 ? "" : "s"}`}
        </span>
      </div>

      {error && (
        <div className="empty">
          <div className="big">Couldn't reach the chain</div>
          <p>
            {error}
            <br />
            The public devnet RPC rate-limits reads — set <code>VITE_RPC_URL</code> to a private
            devnet endpoint.
          </p>
        </div>
      )}

      {loading && !error && (
        <div className="mkt-grid">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skel" style={{ height: 232 }} />
          ))}
        </div>
      )}

      {!loading && !error && shown.length === 0 && (
        <div className="empty">
          <div className="big">No markets yet</div>
          <p>
            Be the first to open one.{" "}
            <Link to="/create" style={{ color: "var(--green-2)" }}>
              Create a market →
            </Link>
          </p>
        </div>
      )}

      {!loading && shown.length > 0 && (
        <div className="mkt-grid">
          {shown.map((row) => (
            <MarketCard key={row.address.toBase58()} row={row} />
          ))}
        </div>
      )}
    </>
  );
}
