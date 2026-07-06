/**
 * Probe devnet TxLINE ODDS data to learn the real field shape — the prerequisite
 * for auto-seeding Arbiter opening odds from the actual TxODDS consensus.
 * Reuses the persisted session (no RPC).
 *
 *   npx tsx scripts/probe_odds.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { resolveConfig } from "../src/config.js";
import { TxlineSession } from "../src/auth/session.js";
import { TxlineRestClient } from "../src/rest/client.js";

const SESSION_FILE = new URL("../.devnet-session.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function arr(r: any): any[] {
  if (Array.isArray(r)) return r;
  return r?.updates ?? r?.data ?? r?.records ?? r?.odds ?? [];
}

async function main() {
  const config = resolveConfig("devnet");
  if (!existsSync(SESSION_FILE)) throw new Error(`no session file at ${SESSION_FILE}`);
  const tokens = JSON.parse(readFileSync(SESSION_FILE, "utf8"));
  const session = TxlineSession.fromTokens(config, tokens);
  const client = new TxlineRestClient(session);
  console.log(`[odds] base=${config.apiBaseUrl} now=${new Date().toISOString()}`);

  let fixtures: any[] = [];
  try { fixtures = await client.fixturesSnapshot(); } catch (e: any) { console.log(`fixtures ERR ${e?.status ?? ""} ${e?.message ?? e}`); }
  console.log(`[fixtures] total=${fixtures.length}`);
  const byComp: Record<string, number> = {};
  for (const f of fixtures) { const c = String(f.CompetitionId ?? "?"); byComp[c] = (byComp[c] ?? 0) + 1; }
  console.log(`[fixtures] by competition: ${JSON.stringify(byComp)}`);

  // Prefer WC (comp 72); fall back to whatever exists.
  const wc = fixtures.filter((f) => f.CompetitionId === 72);
  const sample = (wc.length ? wc : fixtures).slice(0, 6);
  const ids = [...new Set<number>([18172280, 18172379, 18179759, ...sample.map((f) => f.FixtureId as number)])];
  console.log(`[odds] probing ${ids.length} fixtures: ${ids.join(",")}\n`);

  for (const fx of ids) {
    try {
      const r = await client.oddsSnapshot(fx);
      const a = arr(r);
      const fxMeta = fixtures.find((f) => f.FixtureId === fx);
      const label = fxMeta ? `${fxMeta.Participant1} v ${fxMeta.Participant2}` : "?";
      if (!a.length) { console.log(`- fx ${fx} (${label}): odds empty (${r === null ? "null" : Array.isArray(r) ? "[]" : typeof r})`); continue; }
      console.log(`\n=== fx ${fx} (${label}) oddsRecords=${a.length} ===`);
      console.log(`  rec0 keys: ${Object.keys(a[0]).join(",")}`);
      console.log(`  rec0: ${JSON.stringify(a[0]).slice(0, 700)}`);
      // Distinct market/bet-type dimensions if present, to see if goal O/U exists.
      const marketKeys = ["MarketType", "Market", "BetType", "Type", "Name", "MarketId", "OddsType", "Line", "Handicap", "Total"];
      const seen: Record<string, Set<string>> = {};
      for (const rec of a) for (const k of marketKeys) if (rec[k] !== undefined) (seen[k] ??= new Set()).add(String(rec[k]));
      for (const [k, set] of Object.entries(seen)) console.log(`  distinct ${k}: ${[...set].slice(0, 20).join(" | ")}`);
      // Dump a couple more records to see variety.
      for (const rec of a.slice(1, 4)) console.log(`  rec: ${JSON.stringify(rec).slice(0, 500)}`);
    } catch (e: any) {
      console.log(`- fx ${fx}: odds ERR ${e?.status ?? ""} ${(e?.body ?? e?.message ?? e).toString().slice(0, 120)}`);
    }
  }
}

main().catch((e) => { console.error(e?.body || e?.message || e); process.exit(1); });
