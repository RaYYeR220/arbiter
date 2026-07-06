import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useMarket, usePosition } from "../lib/markets";
import { SplitFlap } from "../components/SplitFlap";
import { Crest } from "../components/Crest";
import { TradePanel } from "../components/TradePanel";
import { SettlementCard } from "../components/SettlementCard";
import { cents, pct, fmtUsd, fmtShares, countdown, fmtTimeUTC, toBig } from "../lib/format";

export function MarketDetail() {
  const { address } = useParams();
  const { row, loading, error, reload } = useMarket(address);
  const { position, reload: reloadPos } = usePosition(row?.address);
  const [, setTick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  if (loading) {
    return (
      <div className="grid">
        <div className="skel" style={{ height: 520 }} />
        <div className="skel" style={{ height: 420 }} />
      </div>
    );
  }
  if (error || !row) {
    return (
      <div className="empty">
        <div className="big">Market not found</div>
        <p>
          {error ?? "No market at this address."}{" "}
          <Link to="/" style={{ color: "var(--green-2)" }}>
            Back to markets →
          </Link>
        </p>
      </div>
    );
  }

  const { view, prices, account } = row;
  const resolveSec = Number(account.resolveTime.toString());
  const supply = toBig(account.supplyYes) + toBig(account.supplyNo);
  const yourYes = position ? toBig(position.yesShares) : 0n;
  const yourNo = position ? toBig(position.noShares) : 0n;
  const yourDom = yourYes >= yourNo ? { v: yourYes, s: "YES" } : { v: yourNo, s: "NO" };

  const refresh = () => {
    void reload();
    void reloadPos();
  };

  return (
    <>
      <div className="crumb" style={{ marginTop: 22 }}>
        <Link to="/" className="chip g" style={{ textDecoration: "none" }}>
          ← Markets
        </Link>
        <span className="chip">{view.league}</span>
        <span>{view.stat.label} · O/U</span>
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        <main>
          <div className="mkt-head">
            <h1>{view.title}</h1>
            <div className="matchup">
              <div className="team">
                <Crest code={view.fixture.homeCode} colors={view.homeColors} />
                <span className="nm">{view.fixture.home.toUpperCase()}</span>
              </div>
              <span className="vs">VS</span>
              <div className="team">
                <Crest code={view.fixture.awayCode} colors={view.awayColors} />
                <span className="nm">{view.fixture.away.toUpperCase()}</span>
              </div>
              <span className="tag">
                {view.league} · <b>{view.periodLabel}</b>
              </span>
            </div>
            <div className="kick">
              <span className="pulse" />
              {row.status === "open" ? (
                <>
                  Resolves <b style={{ color: "var(--ink-2)" }}>{fmtTimeUTC(resolveSec)}</b> ·{" "}
                  <span className="cd">{countdown(resolveSec)}</span>
                </>
              ) : (
                <>
                  Settled <b style={{ color: "var(--ink-2)" }}>{fmtTimeUTC(resolveSec)}</b> ·{" "}
                  <span className="cd">{row.outcomeYes ? "YES" : "NO"} won</span>
                </>
              )}
            </div>
          </div>

          {/* THE BOARD */}
          <section className="board-panel">
            <div className="board-rivets" />
            <div className="board-top">
              <div className="lbl">
                Constant-product AMM · <b>YES + NO ≈ $1.00</b>
              </div>
              <div className="live-pill">
                <span className="pulse" /> PRICES LIVE
              </div>
            </div>
            <div className="sides">
              <div className="side yes">
                <div className="side-head">
                  <div className="side-name">YES</div>
                  <div className="side-sub">{view.yesSub}</div>
                </div>
                <div className="price-row">
                  <SplitFlap value={cents(prices.yes)} glow="g" size="lg" />
                  <div className="cents">¢</div>
                </div>
                <div className="implied">
                  implied <span className="pct">{pct(prices.yes)}</span> probability
                </div>
              </div>
              <div className="side no">
                <div className="side-head">
                  <div className="side-name">NO</div>
                  <div className="side-sub">{view.noSub}</div>
                </div>
                <div className="price-row">
                  <SplitFlap value={cents(prices.no)} glow="a" size="lg" />
                  <div className="cents">¢</div>
                </div>
                <div className="implied">
                  implied <span className="pct">{pct(prices.no)}</span> probability
                </div>
              </div>
            </div>
            <div className="split">
              <div className="split-bar">
                <div className="y" style={{ width: `${prices.yes * 100}%` }} />
                <div className="n" style={{ width: `${prices.no * 100}%` }} />
              </div>
              <div className="split-legend">
                <span className="y">▮ YES {pct(prices.yes)}</span>
                <span className="mid">market-implied split</span>
                <span className="n">{pct(prices.no)} NO ▮</span>
              </div>
            </div>
          </section>

          {/* STATS */}
          <div className="stats">
            <div className="stat live">
              <div className="k">
                <span className="d" />
                Liquidity
              </div>
              <div className="v">
                <span className="pre">$</span>
                <SplitFlap value={fmtUsd(account.collateral).replace("$", "")} size="mini" />
              </div>
            </div>
            <div className="stat live">
              <div className="k">
                <span className="d" />
                Shares outstanding
              </div>
              <div className="v">
                <SplitFlap value={fmtShares(supply, 0)} size="mini" />
              </div>
            </div>
            <div className="stat pos">
              <div className="k">
                <span className="d" />
                Your position
              </div>
              <div className="v">
                <SplitFlap value={fmtShares(yourDom.v, 0)} size="mini" />
                <span className="suf">
                  <b>{yourDom.s}</b> shares
                </span>
              </div>
            </div>
          </div>

          <SettlementCard row={row} position={position} onDone={refresh} />
        </main>

        <TradePanel row={row} position={position} onDone={refresh} />
      </div>
    </>
  );
}
