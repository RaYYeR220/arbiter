/**
 * Offline check of the factory planner against REAL TxLINE odds records
 * (captured from devnet via txline-sdk/scripts/probe_odds2.ts). No network.
 *
 *   npx tsx scripts/factory_check.ts
 */
import { planTotalGoalsMarkets, readMatchConsensus, accountDedupeKey, type OddsRecord } from "../src/index.js";

// Verbatim demargined book for Canada v Morocco (fixture 18185036).
const ODDS: OddsRecord[] = [
  { SuperOddsType: "1X2_PARTICIPANT_RESULT", MarketPeriod: "half=1", MarketParameters: null, PriceNames: ["part1", "draw", "part2"], Prices: [6254, 2243, 2536], Bookmaker: "TXLineStablePriceDemargined" },
  { SuperOddsType: "ASIANHANDICAP_PARTICIPANT_GOALS", MarketPeriod: "half=1", MarketParameters: "line=0", PriceNames: ["part1", "part2"], Prices: [3613, 1383] },
  { SuperOddsType: "OVERUNDER_PARTICIPANT_GOALS", MarketPeriod: "half=1", MarketParameters: "line=0.5", PriceNames: ["over", "under"], Prices: [1518, 2929], Bookmaker: "TXLineStablePriceDemargined" },
  { SuperOddsType: "OVERUNDER_PARTICIPANT_GOALS", MarketPeriod: "half=1", MarketParameters: "line=0.75", PriceNames: ["over", "under"], Prices: [1750, 2333], Bookmaker: "TXLineStablePriceDemargined" },
  { SuperOddsType: "OVERUNDER_PARTICIPANT_GOALS", MarketPeriod: "half=1", MarketParameters: "line=1", PriceNames: ["over", "under"], Prices: [2230, 1813], Bookmaker: "TXLineStablePriceDemargined" },
  { SuperOddsType: "OVERUNDER_PARTICIPANT_GOALS", MarketPeriod: "half=1", MarketParameters: "line=1.25", PriceNames: ["over", "under"], Prices: [2920, 1521], Bookmaker: "TXLineStablePriceDemargined" },
  { SuperOddsType: "OVERUNDER_PARTICIPANT_GOALS", MarketPeriod: "half=1", MarketParameters: "line=1.5", PriceNames: ["over", "under"], Prices: [3561, 1390], Bookmaker: "TXLineStablePriceDemargined" },
];

const NOW = 1_783_000_000; // fixed "now" for determinism
const KICKOFF_MS = (NOW + 3600) * 1000; // kicks off in 1h

let failures = 0;
const ok = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error(`  ✗ ${msg}`); } else console.log(`  ✓ ${msg}`); };

const plans = planTotalGoalsMarkets(
  { fixtureId: 18185036, startTimeMs: KICKOFF_MS },
  ODDS,
  { feeBps: 100, fundingWhole: 1000, maxPerFixture: 3, nowSec: NOW },
);

console.log(`\nPlanned ${plans.length} markets:`);
for (const p of plans)
  console.log(
    `  [${p.dedupeKey}] ${p.label} — open YES ${(p.openingYesBps / 100).toFixed(1)}¢ ` +
      `(from ${p.source.bookmaker} ${p.source.superOddsType} line=${p.source.line}) id=${p.marketId}`,
  );

console.log(`\nAssertions:`);
ok(plans.length === 2, `only the two clean half-lines (0.5, 1.5) become markets, got ${plans.length}`);
const l05 = plans.find((p) => p.source.line === 0.5)!;
const l15 = plans.find((p) => p.source.line === 1.5)!;
ok(!!l05 && !!l15, "both 0.5 and 1.5 present; quarter-lines (0.75/1/1.25) dropped");
ok(l05.threshold === 0 && l15.threshold === 1, "Over N.5 => integer threshold floor(line)");
ok(l05.statKey === 1 && l05.statKey2 === 2, "total goals = P1 goals + P2 goals");
ok("add" in (l05.combine ?? {}), "combine op is Add (underflow-safe)");
ok(l05.statPeriod === 1 && l05.statPeriod2 === 1, "half=1 maps to statPeriod 1 for both terms");
// implied over: 1000/1518 = 65.9% ; 1000/3561 = 28.1%
ok(l05.openingYesBps === 6588, `line 0.5 opens at demargined over prob 65.88¢ (got ${l05.openingYesBps})`);
ok(l15.openingYesBps === 2808, `line 1.5 opens at demargined over prob 28.08¢ (got ${l15.openingYesBps})`);
ok(plans[0].source.line === 0.5, "most-liquid-first: line 0.5 (closest to 50/50) sorts ahead of 1.5");
ok(l05.resolveTime === Math.floor(KICKOFF_MS / 1000) + 3600, "first-half market resolves ~1h after kick-off");
// idempotence: the on-chain form of this plan derives the same dedupe key
ok(
  accountDedupeKey({ fixtureId: { toString: () => "18185036" }, statKey: 1, statKey2: 2, statPeriod: 1, threshold: 0, comparison: { greaterThan: {} } }) === l05.dedupeKey,
  "accountDedupeKey(market) == plan.dedupeKey (keeper can skip existing)",
);

const cons = readMatchConsensus(ODDS)!;
console.log(`\n1X2 consensus: home ${(cons.homeBps / 100).toFixed(1)}% / draw ${(cons.drawBps / 100).toFixed(1)}% / away ${(cons.awayBps / 100).toFixed(1)}%`);
ok(cons.homeBps === 1599 && cons.drawBps === 4458 && cons.awayBps === 3943, "readMatchConsensus matches the demargined 1X2 book");

console.log(failures ? `\n❌ ${failures} assertion(s) failed` : `\n✅ all factory assertions passed`);
process.exit(failures ? 1 : 0);
