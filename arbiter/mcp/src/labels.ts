/**
 * Self-contained human labels for a decoded Market account, so the MCP tools
 * return language an agent can reason about (not just numeric ids). Mirrors the
 * TxLINE soccer encodings used across the project (home = odd key, away = +1).
 */
import type { MarketAccount } from "@arbiter/sdk";

const STAT_LABEL: Record<number, string> = {
  1: "goals", 2: "goals", 3: "yellow cards", 4: "yellow cards",
  5: "red cards", 6: "red cards", 7: "corners", 8: "corners",
};
const PERIOD_LABEL: Record<number, string> = {
  0: "full match", 1: "first half", 2: "second half", 3: "extra time 1", 4: "extra time 2", 5: "penalties",
};

const isHome = (k: number) => k % 2 === 1;

/** e.g. "Total goals Over 1.5 · first half" or "P1 goals Over 0.5". */
export function describeMarket(m: MarketAccount): {
  label: string;
  subject: string;
  stat: string;
  ou: "Over" | "Under";
  line: number;
  period: string;
} {
  const gt = "greaterThan" in m.comparison;
  const combined = m.statKey2 != null && m.combine != null;
  const isSub = combined && m.combine != null && "subtract" in m.combine;
  const stat = STAT_LABEL[m.statKey] ?? `stat#${m.statKey}`;
  const subject = combined ? (isSub ? "P1−P2 margin" : "Total") : isHome(m.statKey) ? "P1" : "P2";
  const line = gt ? m.threshold + 0.5 : m.threshold - 0.5;
  const ou: "Over" | "Under" = gt ? "Over" : "Under";
  const period = PERIOD_LABEL[m.statPeriod] ?? `period#${m.statPeriod}`;
  const periodSuffix = m.statPeriod === 0 ? "" : ` · ${period}`;
  return { label: `${subject} ${stat} ${ou} ${line.toFixed(1)}${periodSuffix}`, subject, stat, ou, line, period };
}

export function statusOf(m: MarketAccount): "open" | "resolved" {
  return (m.status as { resolved?: unknown }).resolved !== undefined ? "resolved" : "open";
}

export function outcomeOf(m: MarketAccount): "yes" | "no" | null {
  if (!m.outcome) return null;
  return "yes" in (m.outcome as Record<string, unknown>) ? "yes" : "no";
}
