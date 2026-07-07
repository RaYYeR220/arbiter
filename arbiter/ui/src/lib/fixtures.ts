/**
 * Display metadata for Arbiter markets.
 *
 * On-chain a market stores only numeric ids (fixtureId, statKey, statPeriod,
 * comparison, threshold). This module maps those to human language using the
 * real TxLINE soccer encodings (P1 = home, P2 = away; statKey = period*1000 +
 * base), plus a small registry of known World Cup fixtures.
 */
import type { CSSProperties } from "react";
import type { MarketAccount, ComparisonArg, CombineArg } from "@arbiter/sdk";
import { toBig } from "./format";

export type Subject = "home" | "away";

export interface StatMeta {
  base: number;
  subject: Subject;
  /** singular noun, e.g. "goal" */
  noun: string;
  /** plural, e.g. "goals" */
  nounPlural: string;
  /** short label for selects, e.g. "Goals" */
  label: string;
}

/** Base soccer stat keys (1-8), mirroring txline-sdk SoccerStat. */
export const STATS: Record<number, StatMeta> = {
  1: { base: 1, subject: "home", noun: "goal", nounPlural: "goals", label: "Goals" },
  2: { base: 2, subject: "away", noun: "goal", nounPlural: "goals", label: "Goals" },
  3: { base: 3, subject: "home", noun: "yellow card", nounPlural: "yellow cards", label: "Yellow cards" },
  4: { base: 4, subject: "away", noun: "yellow card", nounPlural: "yellow cards", label: "Yellow cards" },
  5: { base: 5, subject: "home", noun: "red card", nounPlural: "red cards", label: "Red cards" },
  6: { base: 6, subject: "away", noun: "red card", nounPlural: "red cards", label: "Red cards" },
  7: { base: 7, subject: "home", noun: "corner", nounPlural: "corners", label: "Corners" },
  8: { base: 8, subject: "away", noun: "corner", nounPlural: "corners", label: "Corners" },
};

/** statPeriod codes (0-5), mirroring SoccerStatPeriod. */
export const PERIODS: Record<number, string> = {
  0: "Full match",
  1: "First half",
  2: "Second half",
  3: "Extra time 1",
  4: "Extra time 2",
  5: "Penalties",
};

export interface FixtureMeta {
  id: string;
  home: string;
  away: string;
  homeCode: string;
  awayCode: string;
  league: string;
  /** [from,to] CSS gradient stops for the home/away crests */
  homeColor?: [string, string];
  awayColor?: [string, string];
}

/**
 * Known fixtures. Devnet WC fixtures (live TxLINE data) plus showcase finals
 * used for demonstrations. Unknown fixtureIds fall back to a generic rendering.
 */
export const FIXTURES: FixtureMeta[] = [
  {
    id: "18172280", home: "Netherlands", away: "Morocco", homeCode: "NED", awayCode: "MAR",
    league: "World Cup", homeColor: ["#ff7a18", "#c75300"], awayColor: ["#c1272d", "#7c1518"],
  },
  {
    id: "18172379", home: "USA", away: "Bosnia", homeCode: "USA", awayCode: "BIH",
    league: "World Cup", homeColor: ["#3b6cb7", "#1d3f73"], awayColor: ["#1f9d55", "#0f5e31"],
  },
  {
    id: "18179759", home: "Mexico", away: "Ecuador", homeCode: "MEX", awayCode: "ECU",
    league: "World Cup", homeColor: ["#1f7a3d", "#0f4d24"], awayColor: ["#ffd23f", "#1a4b8c"],
  },
  {
    id: "18185036", home: "Canada", away: "Morocco", homeCode: "CAN", awayCode: "MAR",
    league: "World Cup", homeColor: ["#d52b1e", "#8a1610"], awayColor: ["#c1272d", "#1f7a3d"],
  },
  {
    id: "18188721", home: "Paraguay", away: "France", homeCode: "PAR", awayCode: "FRA",
    league: "World Cup", homeColor: ["#d52b1e", "#0038a8"], awayColor: ["#2e4b9e", "#172a63"],
  },
  {
    id: "18193785", home: "USA", away: "Belgium", homeCode: "USA", awayCode: "BEL",
    league: "World Cup", homeColor: ["#3b6cb7", "#1d3f73"], awayColor: ["#2b2b2b", "#c8102e"],
  },
  {
    id: "18202701", home: "Argentina", away: "Egypt", homeCode: "ARG", awayCode: "EGY",
    league: "World Cup", homeColor: ["#7cc6f5", "#3f7fb8"], awayColor: ["#c8102e", "#111111"],
  },
  {
    id: "70000001", home: "Argentina", away: "Brazil", homeCode: "ARG", awayCode: "BRA",
    league: "World Cup Final", homeColor: ["#7cc6f5", "#3f7fb8"], awayColor: ["#ffe14d", "#1d9b4e"],
  },
  {
    id: "70000002", home: "France", away: "England", homeCode: "FRA", awayCode: "ENG",
    league: "World Cup", homeColor: ["#2e4b9e", "#172a63"], awayColor: ["#e8eaed", "#aab0bb"],
  },
  {
    id: "70000003", home: "Spain", away: "Germany", homeCode: "ESP", awayCode: "GER",
    league: "World Cup", homeColor: ["#c60b1e", "#8a0815"], awayColor: ["#2b2b2b", "#0e0e0e"],
  },
  {
    id: "70000004", home: "Portugal", away: "Netherlands", homeCode: "POR", awayCode: "NED",
    league: "World Cup", homeColor: ["#1f7a3d", "#0f4d24"], awayColor: ["#ff7a18", "#c75300"],
  },
];

const FIXTURE_BY_ID = new Map(FIXTURES.map((f) => [f.id, f]));

/** Deterministic crest gradient for an unknown code. */
export function codeColor(code: string): [string, string] {
  let h = 0;
  for (const c of code) h = (h * 31 + c.charCodeAt(0)) % 360;
  return [`hsl(${h} 42% 58%)`, `hsl(${h} 46% 34%)`];
}

export function fixtureMeta(fixtureId: string): FixtureMeta {
  const known = FIXTURE_BY_ID.get(fixtureId);
  if (known) return known;
  return {
    id: fixtureId,
    home: "Home",
    away: "Away",
    homeCode: "P1",
    awayCode: "P2",
    league: "Fixture #" + fixtureId.slice(-6),
  };
}

export function statMeta(statKey: number): StatMeta {
  return STATS[statKey] ?? { base: statKey, subject: "home", noun: "unit", nounPlural: "units", label: "Stat #" + statKey };
}

export function comparisonIsGt(c: ComparisonArg): boolean {
  return "greaterThan" in c;
}
export function comparisonWord(c: ComparisonArg): string {
  return comparisonIsGt(c) ? "more than" : "fewer than";
}

export interface MarketView {
  fixtureId: string;
  fixture: FixtureMeta;
  stat: StatMeta;
  period: number;
  periodLabel: string;
  isGt: boolean;
  threshold: number;
  /** Conventional over/under half-line for the YES side, e.g. 1.5. */
  line: number;
  /** "Over" | "Under" — how the YES side reads against the line. */
  ou: "Over" | "Under";
  /** team the stat is about */
  subjectName: string;
  subjectCode: string;
  subjectColor: [string, string];
  homeColors: [string, string];
  awayColors: [string, string];
  /** "Argentina to score more than 1 goal" */
  title: string;
  /** YES / NO descriptive subtitles */
  yesSub: string;
  noSub: string;
  /** "Argentina vs Brazil" */
  matchup: string;
  league: string;
}

/** Derive all display strings for a market account. */
export function marketView(
  m: Pick<MarketAccount, "fixtureId" | "statKey" | "statPeriod" | "comparison" | "threshold"> & {
    statKey2?: number | null;
    combine?: CombineArg | null;
  },
): MarketView {
  const fixtureId = toBig(m.fixtureId).toString();
  const fixture = fixtureMeta(fixtureId);
  const stat = statMeta(m.statKey);
  const isGt = comparisonIsGt(m.comparison);
  const threshold = m.threshold;
  // Combined (two-stat) market, e.g. P1 goals + P2 goals = total match goals.
  const combined = m.statKey2 != null && m.combine != null;
  const isSubtract = !!m.combine && "subtract" in m.combine;
  const subjectName = combined
    ? isSubtract
      ? `${fixture.homeCode}−${fixture.awayCode} margin`
      : "Total"
    : stat.subject === "home"
      ? fixture.home
      : fixture.away;
  const subjectCode = combined ? "TOT" : stat.subject === "home" ? fixture.homeCode : fixture.awayCode;
  const subjectColor = combined
    ? codeColor("TOT")
    : (stat.subject === "home" ? fixture.homeColor : fixture.awayColor) ?? codeColor(subjectCode);
  // Conventional sportsbook half-line: gt N => Over (N+0.5); lt N => Under (N-0.5).
  // The on-chain predicate is unchanged — this only relabels it without the
  // "is exactly N a win?" ambiguity of an integer line.
  const line = isGt ? threshold + 0.5 : threshold - 0.5;
  const ou: "Over" | "Under" = isGt ? "Over" : "Under";
  const periodSuffix = m.statPeriod === 0 ? "" : ` · ${PERIODS[m.statPeriod] ?? "?"}`;
  const title = `${subjectName} ${stat.label.toLowerCase()} ${ou} ${line.toFixed(1)}${periodSuffix}`;
  // Concrete integer-count ranges per side ("0–0" collapses to "0").
  const range = (lo: number, hi: number | null) =>
    hi === null ? `${lo}+` : lo === hi ? `${lo}` : `${lo}–${hi}`;
  const yesRange = isGt ? range(threshold + 1, null) : range(0, threshold - 1);
  const noRange = isGt ? range(0, threshold) : range(threshold, null);
  const yesSub = `${subjectCode} ${yesRange} ${stat.nounPlural}`;
  const noSub = `${subjectCode} ${noRange} ${stat.nounPlural}`;
  return {
    fixtureId, fixture, stat, period: m.statPeriod, periodLabel: PERIODS[m.statPeriod] ?? "?",
    isGt, threshold, line, ou, subjectName, subjectCode, subjectColor,
    homeColors: fixture.homeColor ?? codeColor(fixture.homeCode),
    awayColors: fixture.awayColor ?? codeColor(fixture.awayCode),
    title, yesSub, noSub,
    matchup: `${fixture.home} vs ${fixture.away}`,
    league: fixture.league,
  };
}

export function crestStyle(colors: [string, string]): CSSProperties {
  return { background: `linear-gradient(160deg, ${colors[0]}, ${colors[1]})` };
}
