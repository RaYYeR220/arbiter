import { useMemo } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Ticker, type TickerItem } from "./Ticker";
import { WalletButton } from "./WalletButton";
import { useArbiter } from "../lib/arbiter";
import { useMarkets } from "../lib/markets";
import { truncate, explorer, cents } from "../lib/format";

const NAV: [string, string][] = [
  ["/", "Markets"],
  ["/create", "Create"],
  ["/portfolio", "Portfolio"],
  ["/oracle", "Oracle"],
];

export function Layout() {
  const { config } = useArbiter();
  const { rows } = useMarkets();
  const pid = config.programId.toBase58();
  const oracle = config.oracleProgram.toBase58();

  const ticker = useMemo<TickerItem[] | undefined>(() => {
    if (!rows || rows.length === 0) return undefined;
    return rows.slice(0, 14).map((r) => ({
      label: `${r.view.subjectCode} ${r.view.stat.label.toLowerCase()} ${r.view.ou} ${r.view.line.toFixed(1)}`,
      price: `YES ${cents(r.prices.yes)}¢`,
      dir: r.prices.yes >= 0.5 ? "up" : "dn",
    }));
  }, [rows]);

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand">
            <div className="mark">
              <b>A</b>
            </div>
            <div className="word">
              ARBI<span>TER</span>
            </div>
          </NavLink>
          <span className="badge-dev">● Devnet</span>
          <nav className="topnav">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => (isActive ? "on" : "")}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="spacer" />
          <WalletButton />
        </div>
      </header>

      <Ticker items={ticker} />

      <main className="wrap">
        <Outlet />
      </main>

      <footer className="foot">
        <div className="foot-l">
          <div className="pid">
            Program
            <a target="_blank" rel="noopener noreferrer" href={explorer(pid)}>
              {truncate(pid)} ↗
            </a>
          </div>
          <div className="pid">
            Oracle
            <a target="_blank" rel="noopener noreferrer" href={explorer(oracle)}>
              {truncate(oracle)} ↗
            </a>
          </div>
          <span className="lic">MIT</span>
        </div>
        <div className="foot-r">
          <span>Solana Devnet</span>
          <span className="word">
            ARBI<span>TER</span>
          </span>
        </div>
      </footer>
    </>
  );
}
