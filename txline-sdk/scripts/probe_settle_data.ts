/**
 * Probe devnet TxLINE data for a PROVABLE stat — the prerequisite for a real
 * on-chain Arbiter settle transcript. Reuses the persisted session (no RPC).
 *
 *   npx tsx scripts/probe_settle_data.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { resolveConfig } from "../src/config.js";
import { TxlineSession } from "../src/auth/session.js";
import { TxlineRestClient } from "../src/rest/client.js";
import { fetchStatValidation } from "../src/verify/proofs.js";

const SESSION_FILE = new URL("../.devnet-session.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function recArr(r: any): any[] {
  if (Array.isArray(r)) return r;
  return r?.updates ?? r?.data ?? r?.records ?? [];
}
const seqOf = (x: any) => x?.Seq ?? x?.seq;
const tsOf = (x: any) => x?.Ts ?? x?.ts ?? x?.Timestamp;
const statsOf = (x: any) => x?.Stats ?? x?.stats;

async function main() {
  const config = resolveConfig("devnet");
  if (!existsSync(SESSION_FILE)) throw new Error(`no session file at ${SESSION_FILE}`);
  const tokens = JSON.parse(readFileSync(SESSION_FILE, "utf8"));
  const session = TxlineSession.fromTokens(config, tokens);
  const client = new TxlineRestClient(session);
  console.log(`[probe] base=${config.apiBaseUrl} now=${Date.now()} (${new Date().toISOString()})`);

  // 1. Fixtures: all + WC (competition 72)
  let fixtures: any[] = [];
  try { fixtures = await client.fixturesSnapshot(); } catch (e: any) { console.log(`fixtures ERR ${e?.status ?? ""} ${e?.message ?? e}`); }
  console.log(`\n[fixtures] total=${fixtures.length}`);
  const byComp: Record<string, number> = {};
  for (const f of fixtures) { const c = String(f.CompetitionId ?? f.Competition ?? "?"); byComp[c] = (byComp[c] ?? 0) + 1; }
  console.log(`[fixtures] by competition: ${JSON.stringify(byComp)}`);
  // show a few
  for (const f of fixtures.slice(0, 8)) {
    console.log(`  fx ${f.FixtureId} comp=${f.CompetitionId}/${f.Competition} ${f.Participant1} v ${f.Participant2} start=${f.StartTime}`);
  }

  // Candidate fixtures: known WC ids + every fixture in the snapshot
  const known = [18172280, 18172379];
  const allIds: number[] = [...new Set<number>([...known, ...fixtures.map((f) => f.FixtureId as number)])];
  console.log(`\n[probe] scanning ${allIds.length} fixtures for stat-bearing records`);

  // Track best candidate proof targets
  const provable: { fixtureId: number; seq: number; statKey: number; value: number; ts: number }[] = [];

  for (const fx of allIds) {
    let recs: any[] = [];
    let src = "";
    for (const [name, fn] of [
      ["updates", () => client.scoresUpdates(fx)],
      ["snapshot", () => client.scoresSnapshot(fx)],
      ["historical", () => client.scoresHistorical(fx)],
    ] as const) {
      try {
        const r = await fn();
        const a = recArr(r);
        if (a.length) { recs = a; src = name; break; }
        if (!src) src = `${name}:empty(${r === null ? "null" : Array.isArray(r) ? "[]" : typeof r})`;
      } catch (e: any) { if (!src) src = `${name}:ERR${e?.status ?? ""}`; }
    }
    if (!recs.length) { console.log(`- fx ${fx}: no records (${src})`); continue; }

    const withStats = recs.filter((x) => { const s = statsOf(x); return s && Object.keys(s).length > 0; });
    const tss = recs.map(tsOf).filter((t) => typeof t === "number");
    const seqs = recs.map(seqOf).filter((s) => typeof s === "number");
    const states = new Set(recs.map((x) => x.GameState ?? x.gameState ?? x.Phase));
    console.log(`\n=== fx ${fx} [${src}] recs=${recs.length} withStats=${withStats.length} seqRange=${seqs.length?Math.min(...seqs):"-"}..${seqs.length?Math.max(...seqs):"-"} tsMax=${tss.length?new Date(Math.max(...tss)).toISOString():"-"} states=${[...states].join(",")} ===`);
    // dump raw keys of first + last record
    console.log(`  rec0 keys: ${Object.keys(recs[0]).join(",")}`);
    console.log(`  rec0: ${JSON.stringify(recs[0]).slice(0, 400)}`);
    const last = recs[recs.length - 1];
    console.log(`  last: seq=${seqOf(last)} ts=${tsOf(last)} state=${last.GameState ?? last.gameState} stats=${JSON.stringify(statsOf(last) ?? {})}`);
    for (const x of withStats.slice(-3))
      console.log(`  STAT seq=${seqOf(x)} ts=${tsOf(x)} state=${x.GameState ?? x.gameState} stats=${JSON.stringify(statsOf(x))}`);

    // 2. Try stat-validation. Prefer seqs of stat-bearing records; else sample across range.
    const candidateSeqs = withStats.length
      ? [...new Set(withStats.map(seqOf).filter((s) => typeof s === "number"))]
      : (seqs.length ? Array.from({ length: 6 }, (_, i) => Math.round(Math.min(...seqs) + (i / 5) * (Math.max(...seqs) - Math.min(...seqs)))) : []);
    const tryStatKeys = [1, 2]; // P1 goals, P2 goals
    let tried = 0;
    for (const seq of candidateSeqs.slice(-8)) {
      for (const statKey of tryStatKeys) {
        if (tried++ > 16) break;
        try {
          const v = await fetchStatValidation(client, { fixtureId: fx, seq, statKey });
          console.log(`  >>> PROOF fx=${fx} seq=${seq} statKey=${statKey} ts=${v.ts} stat=${JSON.stringify(v.statToProve)} proofLens=[sub:${v.subTreeProof?.length},main:${v.mainTreeProof?.length},stat:${v.statProof?.length}]`);
          provable.push({ fixtureId: fx, seq, statKey, value: v.statToProve?.value, ts: v.ts });
        } catch (e: any) {
          const msg = (e?.body ?? e?.message ?? "").toString().slice(0, 80);
          console.log(`  sv fx=${fx} seq=${seq} k=${statKey} ERR ${e?.status ?? ""} ${msg}`);
        }
      }
    }
  }

  console.log(`\n\n========= SUMMARY =========`);
  if (provable.length) {
    console.log(`PROVABLE STATS FOUND: ${provable.length}`);
    for (const p of provable) console.log(`  ${JSON.stringify(p)}`);
  } else {
    console.log(`NO PROVABLE STAT on devnet right now.`);
  }
}

main().catch((e) => { console.error(e?.response?.data || e?.body || e?.message || e); process.exit(1); });
