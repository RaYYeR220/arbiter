import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import BN from "bn.js";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import { Comparison, Combine, type CreateMarketParams } from "@arbiter/sdk";
import { useArbiter } from "../lib/arbiter";
import { useToast } from "../lib/toast";
import { STATS, PERIODS, FIXTURES, marketView } from "../lib/fixtures";
import { toUnits, fmt, fmtTimeUTC } from "../lib/format";

function defaultResolveLocal(): string {
  const d = new Date(Date.now() + 2 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CreateMarket() {
  const { client, connected, config } = useArbiter();
  const { setVisible } = useWalletModal();
  const toast = useToast();
  const nav = useNavigate();

  const [fixtureId, setFixtureId] = useState(FIXTURES[2].id); // Argentina vs Brazil
  const [isTotal, setIsTotal] = useState(false); // total (both teams) vs single team
  const [statKey, setStatKey] = useState(1); // single-team stat
  const [metric, setMetric] = useState(1); // total mode: home key of the metric
  const [statPeriod, setStatPeriod] = useState(0);
  const [over, setOver] = useState(true); // YES side is Over the line
  const [line, setLine] = useState(1.5);
  const [openingPct, setOpeningPct] = useState(50); // opening YES probability (%)
  const [resolveLocal, setResolveLocal] = useState(defaultResolveLocal());
  const [feeBps, setFeeBps] = useState("100");
  const [funding, setFunding] = useState("1000");
  const [mint, setMint] = useState(config.usdcMint.toBase58());
  const [busy, setBusy] = useState(false);

  const fixture = useMemo(() => FIXTURES.find((f) => f.id === fixtureId)!, [fixtureId]);
  // Total markets combine the home (odd) and away (home+1) variant of a metric.
  const effStatKey = isTotal ? metric : statKey;
  const statKey2 = isTotal ? metric + 1 : null;
  const combine = isTotal ? Combine.add() : null;
  // Over (k+0.5) => gt k ; Under (k+0.5) => lt (k+1). Stored threshold stays integer.
  const k = Math.floor(line);
  const thresholdNum = over ? k : k + 1;
  const comparison = over ? Comparison.greaterThan() : Comparison.lessThan();
  const openingYesBps = Math.min(9900, Math.max(100, Math.round(openingPct * 100)));
  const resolveSec = Math.floor(new Date(resolveLocal).getTime() / 1000);

  const preview = useMemo(
    () =>
      marketView({
        fixtureId: new BN(fixtureId),
        statKey: effStatKey,
        statPeriod,
        statKey2,
        combine,
        comparison,
        threshold: thresholdNum,
      }),
    [fixtureId, effStatKey, statKey2, isTotal, statPeriod, over, thresholdNum],
  );

  const errors: string[] = [];
  if (!(resolveSec > Math.floor(Date.now() / 1000))) errors.push("Resolve time must be in the future");
  if (!(Number(funding) > 0)) errors.push("Funding must be greater than 0");
  if (Number(feeBps) < 0 || Number(feeBps) > 500) errors.push("Fee must be 0–500 bps (≤ 5%)");
  let mintPk: PublicKey | null = null;
  try {
    mintPk = new PublicKey(mint);
  } catch {
    errors.push("Collateral mint is not a valid address");
  }

  async function submit() {
    if (!connected) {
      setVisible(true);
      return;
    }
    if (errors.length || !mintPk) {
      toast(errors[0] ?? "Check the form", "amber");
      return;
    }
    setBusy(true);
    try {
      const params: CreateMarketParams = {
        marketId: BigInt(Date.now()),
        fixtureId: BigInt(fixtureId),
        statKey: effStatKey,
        statPeriod,
        statKey2,
        combine,
        comparison,
        threshold: thresholdNum,
        resolveTime: resolveSec,
        feeBps: Math.floor(Number(feeBps)),
        funding: toUnits(funding),
        openingYesBps,
        collateralMint: mintPk.equals(config.usdcMint) ? undefined : mintPk,
      };
      const { market, signature } = await client.createMarket(params);
      toast(`Market created — ${signature.slice(0, 8)}… ↗`);
      nav(`/market/${market.toBase58()}`);
    } catch (e) {
      const m = (e as Error).message ?? String(e);
      toast(/rejected/i.test(m) ? "Transaction rejected" : m.slice(0, 130), "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Open a <span>market</span>
          </h1>
          <p className="sub">
            Seed a binary over/under market on any World Cup match stat. Your funding seeds the
            constant-product AMM; the market then settles itself from a TxLINE Merkle proof at
            full-time. You earn the trading fee on every swap.
          </p>
        </div>
      </div>

      <div className="create-grid">
        <div className="form-card">
          <div className="form-sec-title">Match &amp; statistic</div>

          <div className="field">
            <label>Fixture</label>
            <select className="select" value={fixtureId} onChange={(e) => setFixtureId(e.target.value)}>
              {FIXTURES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.home} vs {f.away} — {f.league}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Market type</label>
            <div className="seg">
              <button className={!isTotal ? "on" : ""} onClick={() => setIsTotal(false)}>
                Single team
              </button>
              <button className={isTotal ? "on" : ""} onClick={() => setIsTotal(true)}>
                Total (both teams)
              </button>
            </div>
          </div>

          <div className="two-col">
            <div className="field">
              <label>{isTotal ? "Metric" : "Statistic"}</label>
              {isTotal ? (
                <select className="select" value={metric} onChange={(e) => setMetric(Number(e.target.value))}>
                  {[1, 7, 3, 5].map((hk) => (
                    <option key={hk} value={hk}>
                      Total {STATS[hk].label}
                    </option>
                  ))}
                </select>
              ) : (
                <select className="select" value={statKey} onChange={(e) => setStatKey(Number(e.target.value))}>
                  {Object.values(STATS).map((s) => (
                    <option key={s.base} value={s.base}>
                      {(s.subject === "home" ? fixture.home : fixture.away)} {s.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="field">
              <label>Period</label>
              <select className="select" value={statPeriod} onChange={(e) => setStatPeriod(Number(e.target.value))}>
                {Object.entries(PERIODS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="two-col">
            <div className="field">
              <label>YES side</label>
              <div className="seg">
                <button className={over ? "on" : ""} onClick={() => setOver(true)}>
                  Over
                </button>
                <button className={!over ? "on amber" : ""} onClick={() => setOver(false)}>
                  Under
                </button>
              </div>
            </div>
            <div className="field">
              <label>Line</label>
              <select className="select" value={line} onChange={(e) => setLine(Number(e.target.value))}>
                {[0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5].map((l) => (
                  <option key={l} value={l}>
                    {l.toFixed(1)}
                  </option>
                ))}
              </select>
              <div className="hint">
                YES wins if {over ? "more than" : "fewer than"} {line.toFixed(1)}{" "}
                {preview.stat.nounPlural} ({over ? `${thresholdNum + 1}+` : `0–${Math.max(0, thresholdNum - 1)}`}).
              </div>
            </div>
          </div>

          <div className="form-sec-title">Settlement &amp; liquidity</div>

          <div className="field">
            <label>Resolve time (full-time)</label>
            <input className="input" type="datetime-local" value={resolveLocal} onChange={(e) => setResolveLocal(e.target.value)} />
            <div className="hint">
              Trading closes and settlement opens at this time · {isFinite(resolveSec) ? fmtTimeUTC(resolveSec) : "—"}
            </div>
          </div>

          <div className="two-col">
            <div className="field">
              <label>Fee (bps)</label>
              <input className="input" inputMode="numeric" value={feeBps} onChange={(e) => setFeeBps(e.target.value.replace(/[^0-9]/g, ""))} />
              <div className="hint">{(Number(feeBps) / 100 || 0).toFixed(2)}% per trade · max 5%.</div>
            </div>
            <div className="field">
              <label>Funding (USDC)</label>
              <input className="input" inputMode="decimal" value={funding} onChange={(e) => setFunding(e.target.value.replace(/[^0-9.]/g, ""))} />
              <div className="hint">Seeds the AMM liquidity at your opening odds.</div>
            </div>
          </div>

          <div className="field">
            <label>Opening odds — YES probability</label>
            <input
              className="input"
              type="range"
              min={1}
              max={99}
              step={1}
              value={Math.min(99, Math.max(1, openingPct))}
              onChange={(e) => setOpeningPct(Number(e.target.value))}
            />
            <div className="hint">
              Opens at <b style={{ color: "var(--green-2)" }}>YES {Math.min(99, Math.max(1, openingPct))}¢</b> ·{" "}
              <b style={{ color: "var(--amber-2)" }}>NO {100 - Math.min(99, Math.max(1, openingPct))}¢</b> — set near the
              true odds so early traders can't skim the pool.
            </div>
          </div>

          <div className="field">
            <label>Collateral mint</label>
            <input className="input" value={mint} onChange={(e) => setMint(e.target.value.trim())} spellCheck={false} />
            <div className="hint">
              Defaults to devnet USDC (faucet.circle.com). Any SPL mint you hold works for a demo market.
            </div>
          </div>

          {errors.length > 0 && (
            <div className="hint" style={{ color: "var(--amber-2)", marginBottom: 14 }}>
              ⚠ {errors[0]}
            </div>
          )}

          <button className="btn-primary" style={{ width: "100%" }} disabled={busy} onClick={submit}>
            {busy ? "Confirm in wallet…" : !connected ? "Connect wallet to create" : "Create market"}
          </button>
        </div>

        <div className="preview-card">
          <div className="pv-label">Live preview</div>
          <h2>{preview.title}</h2>
          <div className="pv-row">
            <span className="l">Matchup</span>
            <span className="v">{preview.matchup}</span>
          </div>
          <div className="pv-row">
            <span className="l">Line</span>
            <span className="v">
              {preview.ou} {line.toFixed(1)} {preview.stat.nounPlural}
            </span>
          </div>
          <div className="pv-row">
            <span className="l">On-chain predicate</span>
            <span className="v">
              {preview.stat.label.toLowerCase().replace(/\s+/g, "_")}({preview.subjectCode}) {over ? ">" : "<"}{" "}
              {thresholdNum}
            </span>
          </div>
          <div className="pv-row">
            <span className="l">Period</span>
            <span className="v">{preview.periodLabel}</span>
          </div>
          <div className="pv-row">
            <span className="l">Resolves</span>
            <span className="v">{isFinite(resolveSec) ? fmtTimeUTC(resolveSec) : "—"}</span>
          </div>
          <div className="pv-row">
            <span className="l">Fee</span>
            <span className="v">{(Number(feeBps) / 100 || 0).toFixed(2)}%</span>
          </div>
          <div className="pv-row">
            <span className="l">Funding</span>
            <span className="v">${fmt(Number(funding) || 0, 0)}</span>
          </div>
          <div className="pv-row">
            <span className="l">Opening price</span>
            <span className="v">
              YES {Math.min(99, Math.max(1, openingPct))}¢ · NO {100 - Math.min(99, Math.max(1, openingPct))}¢
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
