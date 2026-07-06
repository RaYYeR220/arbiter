/**
 * Deep-dump TxLINE odds for the fixtures that carry a book, grouped by
 * SuperOddsType, with the implied de-vigged probability computed from Prices.
 *
 *   npx tsx scripts/probe_odds2.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { resolveConfig } from "../src/config.js";
import { TxlineSession } from "../src/auth/session.js";
import { TxlineRestClient } from "../src/rest/client.js";

const SESSION_FILE = new URL("../.devnet-session.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const arr = (r: any): any[] => (Array.isArray(r) ? r : r?.updates ?? r?.data ?? []);

async function main() {
  const config = resolveConfig("devnet");
  if (!existsSync(SESSION_FILE)) throw new Error("no session");
  const tokens = JSON.parse(readFileSync(SESSION_FILE, "utf8"));
  const client = new TxlineRestClient(TxlineSession.fromTokens(config, tokens));

  const fixtures = await client.fixturesSnapshot();
  const withBook: number[] = [];
  for (const f of fixtures) {
    const a = arr(await client.oddsSnapshot(f.FixtureId));
    if (a.length) withBook.push(f.FixtureId);
  }
  console.log(`fixtures with a book: ${withBook.join(",")}\n`);

  for (const fx of withBook) {
    const meta = fixtures.find((f) => f.FixtureId === fx);
    const a = arr(await client.oddsSnapshot(fx));
    console.log(`\n######## fx ${fx} — ${meta?.Participant1} v ${meta?.Participant2} — ${a.length} records ########`);
    const byType: Record<string, any[]> = {};
    for (const r of a) (byType[r.SuperOddsType] ??= []).push(r);
    for (const [type, recs] of Object.entries(byType)) {
      console.log(`\n  ── ${type} (${recs.length}) ──`);
      for (const r of recs) {
        const prices: number[] = r.Prices ?? [];
        const implied = prices.map((p) => (p > 0 ? (1000 / p) : 0));
        const sum = implied.reduce((s, x) => s + x, 0);
        const pct = implied.map((x) => (x * 100).toFixed(1) + "%");
        console.log(
          `    period=${r.MarketPeriod ?? "FT"} params=${r.MarketParameters ?? "-"} ` +
            `names=[${(r.PriceNames ?? []).join(",")}] prices=[${prices.join(",")}] ` +
            `implied=[${pct.join(",")}] sum=${(sum * 100).toFixed(1)}%`,
        );
      }
    }
  }
}

main().catch((e) => { console.error(e?.body || e?.message || e); process.exit(1); });
