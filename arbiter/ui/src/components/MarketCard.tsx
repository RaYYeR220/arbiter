import { useNavigate } from "react-router-dom";
import type { MarketRow } from "../lib/markets";
import { SplitFlap } from "./SplitFlap";
import { Crest } from "./Crest";
import { cents, fmtUsd, countdown } from "../lib/format";

export function MarketCard({ row }: { row: MarketRow }) {
  const nav = useNavigate();
  const { view, prices, status, outcomeYes, account } = row;
  const resolveSec = Number(account.resolveTime.toString());

  return (
    <div className="mcard" onClick={() => nav(`/market/${row.address.toBase58()}`)}>
      <div className="top">
        <span className="league">
          <Crest code={view.subjectCode} colors={view.subjectColor} sm />
          {view.league}
        </span>
        {status === "open" ? (
          <span className="status-pill open">
            <span className="pulse" />
            OPEN
          </span>
        ) : (
          <span className={"status-pill " + (outcomeYes ? "resolved" : "amber")}>
            {outcomeYes ? "YES ✓" : "NO ✓"}
          </span>
        )}
      </div>

      <h3>{view.title}</h3>

      <div className="teams">
        <Crest code={view.fixture.homeCode} colors={view.homeColors} sm />
        {view.fixture.home}
        <span className="vs">VS</span>
        {view.fixture.away}
        <Crest code={view.fixture.awayCode} colors={view.awayColors} sm />
      </div>

      <div className="price-mini">
        <div className="pm yes">
          <div className="pl">YES</div>
          <div className="pv">
            <SplitFlap value={cents(prices.yes)} glow="g" size="sm" />¢
          </div>
        </div>
        <div className="pm no">
          <div className="pl">NO</div>
          <div className="pv">
            <SplitFlap value={cents(prices.no)} glow="a" size="sm" />¢
          </div>
        </div>
      </div>

      <div className="mini-split">
        <div className="y" style={{ width: `${prices.yes * 100}%` }} />
        <div className="n" style={{ width: `${prices.no * 100}%` }} />
      </div>

      <div className="foot">
        <span>
          Liquidity <span className="liq">{fmtUsd(account.collateral, { compact: true })}</span>
        </span>
        <span>{status === "open" ? countdown(resolveSec) : "Settled"}</span>
      </div>
    </div>
  );
}
