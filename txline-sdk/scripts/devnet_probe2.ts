/**
 * Devnet probe #2: pull the full score sequence for a WC fixture and surface
 * records that carry stats (goals), with their seq / Ts / GameState — so we can
 * pick a settleable (fixtureId, seq, statKey, value) and a resolve_time.
 */
import * as anchor from "@coral-xyz/anchor";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolveConfig, SERVICE_LEVEL, type TxlineConfig } from "../src/config.js";
import { getTxoracleProgram } from "../src/onchain/program.js";
import { TxlineSession } from "../src/auth/session.js";
import { TxlineRestClient } from "../src/rest/client.js";
import type { Program } from "@coral-xyz/anchor";

const FIXTURES = [18172280, 18172379]; // Netherlands-Morocco, USA-Bosnia
const SESSION_FILE = new URL("../.devnet-session.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

/** Reuse a persisted session (jwt+apiToken) to avoid re-subscribing. */
export async function loadOrCreateSession(
  config: TxlineConfig,
  program: Program<any>,
  payer: anchor.web3.Signer,
): Promise<TxlineSession> {
  if (existsSync(SESSION_FILE)) {
    const t = JSON.parse(readFileSync(SESSION_FILE, "utf8"));
    return TxlineSession.fromTokens(config, t);
  }
  const s = await TxlineSession.create({
    config, program, payer,
    serviceLevel: SERVICE_LEVEL.DELAYED_60S, durationWeeks: 4,
  });
  writeFileSync(SESSION_FILE, JSON.stringify({ jwt: s.jwt, apiToken: s.apiToken }));
  return s;
}

async function main() {
  const config = resolveConfig("devnet");
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = getTxoracleProgram(config, provider);
  const payer = (provider.wallet as anchor.Wallet).payer;

  const session = await loadOrCreateSession(config, program, payer);
  console.log("[probe2] session ready");
  const client = new TxlineRestClient(session);
  const now = Date.now();
  console.log(`[probe2] now = ${now} (${new Date(now).toISOString()})`);

  for (const fx of FIXTURES) {
    let recs: any[] = [];
    try { const r = await client.scoresUpdates(fx); if (Array.isArray(r)) recs = r; } catch {}
    if (!recs.length) { try { const r = await client.scoresHistorical(fx); if (Array.isArray(r)) recs = r; } catch {} }
    console.log(`\n==== fixture ${fx}: ${recs?.length ?? 0} records ====`);
    if (!recs?.length) continue;

    const withStats = recs.filter((r) => r?.Stats && Object.keys(r.Stats).length > 0);
    const tss = recs.map((r) => r.Ts).filter((t) => typeof t === "number");
    console.log(`  Ts range: ${Math.min(...tss)} .. ${Math.max(...tss)} (${new Date(Math.max(...tss)).toISOString()})`);
    console.log(`  records with Stats: ${withStats.length}`);
    const states = new Set(recs.map((r) => r.GameState));
    console.log(`  GameStates seen: ${[...states].join(", ")}`);

    // last few stat-bearing records
    for (const r of withStats.slice(-3)) {
      console.log(`  seq=${r.Seq} ts=${r.Ts} state=${r.GameState} action=${r.Action} Stats=${JSON.stringify(r.Stats)}`);
    }
    // also show the very last record overall
    const last = recs[recs.length - 1];
    console.log(`  LAST: seq=${last.Seq} ts=${last.Ts} state=${last.GameState} Stats=${JSON.stringify(last.Stats || {})}`);
  }
}

main().catch((e) => { console.error(e?.response?.data || e?.message || e); process.exit(1); });
