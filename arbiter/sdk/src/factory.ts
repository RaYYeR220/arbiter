/**
 * Auto-listing factory: turn a TxODDS odds book into a slate of settleable
 * Arbiter markets.
 *
 * This is the piece that makes Arbiter a *platform* rather than a manual demo.
 * TxODDS ships two public products — a de-margined price feed and an on-chain
 * `validate_stat` verifier — and this module consumes BOTH: it reads the
 * demargined book to seed each market's opening odds, and it emits markets whose
 * predicate settles against the same provider's Merkle proofs.
 *
 * It is pure: `planTotalGoalsMarkets` takes the odds records a caller already
 * fetched (via `@superteam/txline-sdk`) and returns market plans — no I/O, no
 * RPC. A keeper script wraps it with fetch + create (see `scripts/factory_run.ts`).
 *
 * Scope note: only **total goals Over/Under** markets are emitted on-chain. They
 * combine `P1 goals + P2 goals` with `CombineOp::Add`, which is underflow-safe
 * and covered end to end (SDK + program + LiteSVM). Result (1X2) and handicap
 * markets are surfaced as read-only consensus (see `readMatchConsensus`) but not
 * auto-listed, because their on-chain form needs the signed `Subtract` path,
 * which is not yet proven against the live oracle.
 */
import { Comparison, Combine, type ComparisonArg, type CombineArg } from "./types.js";

/** The subset of a TxLINE demargined odds record this module consumes. */
export interface OddsRecord {
  SuperOddsType?: string;
  /** e.g. "line=1.5" (over/under line or handicap). */
  MarketParameters?: string | null;
  /** e.g. "half=1" (first half), "half=2", or null/"FT" (full match). */
  MarketPeriod?: string | null;
  /** e.g. ["over","under"] or ["part1","draw","part2"]. */
  PriceNames?: string[];
  /** Decimal odds × 1000 (5469 => 5.469). */
  Prices?: number[];
  Bookmaker?: string;
  [key: string]: unknown;
}

/** Minimal fixture metadata the planner needs. */
export interface FactoryFixture {
  fixtureId: number;
  /** Kick-off, unix ms (TxLINE `StartTime`). */
  startTimeMs: number;
}

export interface FactoryPolicy {
  feeBps: number;
  /** Whole collateral tokens seeding each market's AMM. */
  fundingWhole: number;
  /** Seconds after kick-off a full-match market resolves (default 2.5h). */
  ftResolveOffsetSec?: number;
  /** Seconds after kick-off a first-half market resolves (default 1h). */
  htResolveOffsetSec?: number;
  /** Cap markets emitted per fixture (default 3, most liquid lines first). */
  maxPerFixture?: number;
  /** Clamp opening odds away from the rails (defaults 100 / 9900 bps). */
  minOpeningBps?: number;
  maxOpeningBps?: number;
  /** Only list markets whose kick-off is still in the future (default true). */
  requireFutureKickoff?: boolean;
  /** "now" in unix seconds, for deterministic/testable resolve times. */
  nowSec?: number;
}

/** A fully-specified market ready to hand to `ArbiterClient.createMarket`. */
export interface MarketPlan {
  /** Deterministic per spec, so re-running the keeper is idempotent. */
  marketId: bigint;
  fixtureId: number;
  statKey: number;
  statPeriod: number;
  statKey2: number | null;
  statPeriod2: number;
  combine: CombineArg | null;
  comparison: ComparisonArg;
  threshold: number;
  /** Unix seconds. */
  resolveTime: number;
  feeBps: number;
  fundingWhole: number;
  openingYesBps: number;
  /** Human label, e.g. "Total goals Over 1.5 · First half". */
  label: string;
  /** Provenance, for logs and the keeper/oracle UI. */
  source: {
    bookmaker: string;
    superOddsType: string;
    line: number;
    impliedOverBps: number;
  };
  /** Stable identity of this market spec (same spec => same PDA). */
  dedupeKey: string;
}

/** Soccer stat keys (home = odd, away = home + 1); goals = base 1/2. */
const GOALS_HOME = 1;
const GOALS_AWAY = 2;

/** Map a TxLINE `MarketPeriod` string to our SoccerStatPeriod code. */
export function periodCode(marketPeriod: string | null | undefined): number {
  if (!marketPeriod || /^ft$/i.test(marketPeriod)) return 0; // full match
  const m = /half=(\d)/i.exec(marketPeriod);
  if (m) return Number(m[1]); // half=1 -> 1, half=2 -> 2
  return 0;
}

const PERIOD_LABEL: Record<number, string> = {
  0: "Full match",
  1: "First half",
  2: "Second half",
};

/** Parse "line=1.5" -> 1.5 (or null if absent/unparseable). */
export function parseLine(marketParameters: string | null | undefined): number | null {
  if (!marketParameters) return null;
  const m = /line=(-?\d+(?:\.\d+)?)/i.exec(marketParameters);
  return m ? Number(m[1]) : null;
}

/** A clean sportsbook half-line (…, 0.5, 1.5, 2.5) maps to an integer threshold. */
function isHalfLine(line: number): boolean {
  return Math.abs((line * 2) % 2) === 1;
}

/** FNV-1a 64-bit — a stable u64 market id from a spec string. */
function fnv1a64(s: string): bigint {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * prime) & mask;
  }
  return h;
}

/**
 * Stable identity for a total-goals market spec. Computed identically from a
 * {@link MarketPlan} and from an on-chain market (see {@link accountDedupeKey})
 * so a keeper can skip markets that already exist.
 */
export function dedupeKey(
  fixtureId: number,
  statKey: number,
  statKey2: number | null,
  statPeriod: number,
  threshold: number,
  gt: boolean,
): string {
  return `${fixtureId}:${statKey}:${statKey2 ?? "-"}:${statPeriod}:${threshold}:${gt ? "gt" : "lt"}`;
}

/** The same key derived from a decoded Market account (BN-tolerant). */
export function accountDedupeKey(a: {
  fixtureId: { toString(): string };
  statKey: number;
  statKey2: number | null;
  statPeriod: number;
  threshold: number;
  comparison: ComparisonArg;
}): string {
  const gt = "greaterThan" in a.comparison;
  return dedupeKey(Number(a.fixtureId.toString()), a.statKey, a.statKey2, a.statPeriod, a.threshold, gt);
}

/** Result (1X2) consensus, read-only. Percentages in bps (sum ≈ 10000). */
export interface MatchConsensus {
  period: number;
  homeBps: number;
  drawBps: number;
  awayBps: number;
}

/** Implied de-vigged probability from a decimal-odds×1000 price, in bps. */
function impliedBps(priceX1000: number): number {
  return priceX1000 > 0 ? Math.round((1000 / priceX1000) * 10000) : 0;
}

/** Extract the full-match 1X2 consensus, if the book carries it. */
export function readMatchConsensus(odds: OddsRecord[]): MatchConsensus | null {
  const ft = odds.find(
    (o) =>
      o.SuperOddsType === "1X2_PARTICIPANT_RESULT" &&
      periodCode(o.MarketPeriod) === 0 &&
      (o.PriceNames ?? []).length === 3,
  );
  const rec = ft ?? odds.find((o) => o.SuperOddsType === "1X2_PARTICIPANT_RESULT" && (o.PriceNames ?? []).length === 3);
  if (!rec || !rec.Prices) return null;
  const [p1, draw, p2] = rec.Prices;
  return {
    period: periodCode(rec.MarketPeriod),
    homeBps: impliedBps(p1),
    drawBps: impliedBps(draw),
    awayBps: impliedBps(p2),
  };
}

/**
 * Plan the total-goals Over/Under markets for one fixture from its odds book.
 * Emits at most `maxPerFixture` markets, preferring lines whose implied odds are
 * nearest a coin-flip (the most liquid, most interesting lines to trade).
 */
export function planTotalGoalsMarkets(
  fixture: FactoryFixture,
  odds: OddsRecord[],
  policy: FactoryPolicy,
): MarketPlan[] {
  const nowSec = policy.nowSec ?? Math.floor(Date.now() / 1000);
  const ftOffset = policy.ftResolveOffsetSec ?? 150 * 60; // 2.5h
  const htOffset = policy.htResolveOffsetSec ?? 60 * 60; // 1h
  const minBps = policy.minOpeningBps ?? 100;
  const maxBps = policy.maxOpeningBps ?? 9900;
  const maxPer = policy.maxPerFixture ?? 3;
  const kickoffSec = Math.floor(fixture.startTimeMs / 1000);

  if ((policy.requireFutureKickoff ?? true) && kickoffSec <= nowSec) return [];

  const clampBps = (b: number) => Math.min(maxBps, Math.max(minBps, b));
  const plans: MarketPlan[] = [];
  const seen = new Set<string>();

  for (const o of odds) {
    if (o.SuperOddsType !== "OVERUNDER_PARTICIPANT_GOALS") continue;
    const names = o.PriceNames ?? [];
    const over = names.indexOf("over");
    const under = names.indexOf("under");
    if (over < 0 || under < 0 || !o.Prices) continue;

    const line = parseLine(o.MarketParameters);
    if (line == null || !isHalfLine(line)) continue; // only clean .5 lines

    const statPeriod = periodCode(o.MarketPeriod);
    const resolveTime = (statPeriod === 1 ? kickoffSec + htOffset : kickoffSec + ftOffset);
    const threshold = Math.floor(line); // Over line => YES = total > threshold
    const openingYesBps = clampBps(impliedBps(o.Prices[over]));
    const key = dedupeKey(fixture.fixtureId, GOALS_HOME, GOALS_AWAY, statPeriod, threshold, true);
    if (seen.has(key)) continue;
    seen.add(key);

    plans.push({
      marketId: fnv1a64(key),
      fixtureId: fixture.fixtureId,
      statKey: GOALS_HOME,
      statPeriod,
      statKey2: GOALS_AWAY,
      statPeriod2: statPeriod,
      combine: Combine.add(),
      comparison: Comparison.greaterThan(),
      threshold,
      resolveTime,
      feeBps: policy.feeBps,
      fundingWhole: policy.fundingWhole,
      openingYesBps,
      label: `Total goals Over ${line.toFixed(1)} · ${PERIOD_LABEL[statPeriod] ?? "?"}`,
      source: {
        bookmaker: String(o.Bookmaker ?? "TxODDS"),
        superOddsType: o.SuperOddsType,
        line,
        impliedOverBps: impliedBps(o.Prices[over]),
      },
      dedupeKey: key,
    });
  }

  // Most liquid first: opening odds closest to 50/50.
  plans.sort((a, b) => Math.abs(a.openingYesBps - 5000) - Math.abs(b.openingYesBps - 5000));
  return plans.slice(0, maxPer);
}
