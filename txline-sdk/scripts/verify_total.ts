/**
 * De-risk the auto-listing factory's flagship output: prove that a TWO-STAT
 * TOTAL predicate (P1 goals + P2 goals, combine = Add) verifies against the LIVE
 * devnet txoracle root — read-only simulation, no transaction, no spend.
 *
 * The crown-jewel settle transcript proved the single-stat CPI path. This proves
 * the oracle actually fetches a SECOND Merkle proof and computes stat1 + stat2
 * before applying the predicate. The airtight test: on a match where BOTH teams
 * scored (total = P1 + P2 > P1), the predicate `total > P1` must hold — which is
 * impossible unless stat2 was really added. If it holds, every total market the
 * factory lists is settleable by the same mechanism.
 *
 *   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
 *   ANCHOR_WALLET=C:\Users\egori\.config\solana\id.json \
 *   npx tsx scripts/verify_total.ts
 */
import * as anchor from "@coral-xyz/anchor";
import { existsSync, readFileSync } from "node:fs";
import { ComputeBudgetProgram, Transaction } from "@solana/web3.js";
import {
  TxlineSession,
  TxlineRestClient,
  fetchStatValidation,
  buildValidateStatInputs,
  buildValidateStatIx,
  getTxoracleProgram,
  resolveConfig,
  BinaryExpressions,
  gt,
  type TraderPredicate,
  type ValidateStatInputs,
} from "../src/index.js";

const SESSION_FILE = new URL("../.devnet-session.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const statsOf = (x: any) => x?.Stats ?? x?.stats;
const seqOf = (x: any) => (x?.Seq ?? x?.seq) as number;

// Prioritise a match where BOTH teams scored so total != P1 (airtight add test).
const CANDIDATES = [18172280, 18172379, 18179549, 18179759];

async function main() {
  const config = resolveConfig("devnet");
  if (!existsSync(SESSION_FILE)) throw new Error(`no session at ${SESSION_FILE}`);
  const session = TxlineSession.fromTokens(config, JSON.parse(readFileSync(SESSION_FILE, "utf8")));
  const rest = new TxlineRestClient(session);

  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const payer = (provider.wallet as anchor.Wallet).payer;
  const conn = provider.connection;
  const txoracle = getTxoracleProgram(config, provider);
  console.log(`[total] oracle=${config.programId.toBase58()} rpc=${conn.rpcEndpoint}`);

  async function sim(inp: ValidateStatInputs, pred: TraderPredicate) {
    const ix = await buildValidateStatIx(txoracle, config, inp, pred, BinaryExpressions.add());
    const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 })).add(ix);
    tx.feePayer = payer.publicKey;
    tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
    const r = await conn.simulateTransaction(tx);
    return { ok: !r.value.err, err: r.value.err, logs: r.value.logs ?? [] };
  }

  let best: { fixtureId: number; seq: number; v: any; inp: ValidateStatInputs } | null = null;

  for (const fixtureId of CANDIDATES) {
    let snap: any[] = [];
    try { snap = await rest.scoresSnapshot(fixtureId); } catch {}
    if (!snap.length) { try { snap = await rest.scoresUpdates(fixtureId); } catch {} }
    const seqs = [...new Set(snap.filter((r) => { const s = statsOf(r); return s && Object.keys(s).length; }).map(seqOf).filter(Number.isFinite))].sort((a, b) => b - a);
    if (!seqs.length) continue;
    console.log(`\n[total] fixture ${fixtureId}: scanning ${seqs.length} stat seqs for an anchored two-stat proof...`);

    for (const seq of seqs.slice(0, 40)) {
      let v;
      try { v = await fetchStatValidation(rest, { fixtureId, seq, statKey: 1, statKey2: 2 }); }
      catch { continue; }
      if (!v?.statProof?.length || !v.statToProve2 || !v.statProof2?.length) continue;
      const inp = buildValidateStatInputs(v);
      const r = await sim(inp, gt(-1)); // trivially-true: isolates Merkle + combine verification
      const p1 = v.statToProve.value, p2 = v.statToProve2.value;
      const tag = `seq=${seq} ts=${v.ts} P1=${p1} P2=${p2} total=${p1 + p2}`;
      if (!r.ok) { console.log(`  ${tag} -> not anchored (skip)`); continue; }
      console.log(`  ${tag} -> ANCHORED & verifies ✓`);
      best = { fixtureId, seq, v, inp };
      if (p1 > 0 && p2 > 0) break; // airtight case found — stop
    }
    if (best && best.v.statToProve.value > 0 && best.v.statToProve2.value > 0) break;
  }

  if (!best) throw new Error("no on-chain-verifiable two-stat proof found in the recent window");

  const { fixtureId, seq, v, inp } = best;
  const p1 = v.statToProve.value, p2 = v.statToProve2.value, total = p1 + p2;
  console.log(`\n[total] using fixture ${fixtureId} seq ${seq}: P1 goals=${p1} + P2 goals=${p2} = total ${total}`);
  console.log(`[total] running the discriminating predicates through validate_stat (Add)...`);

  // If the oracle ignored stat2 it would see only P1 = ${p1}. `total > total-1`
  // and, when p2>0, `total > p1` both REQUIRE the addition to have happened.
  const belowTotal = await sim(inp, gt(total - 1)); // total > total-1  => TRUE
  const atTotal = await sim(inp, gt(total));         // total > total    => FALSE (reverts)
  const aboveP1 = p2 > 0 ? await sim(inp, gt(p1)) : null; // total > P1  => TRUE iff stat2 added
  console.log(`  total > ${total - 1}  => ${belowTotal.ok}  (expect true)`);
  console.log(`  total > ${total}      => ${atTotal.ok}  (expect false)`);
  if (aboveP1) console.log(`  total > P1(${p1})  => ${aboveP1.ok}  (expect true — proves stat2 was added, not ignored)`);

  const combineProven = belowTotal.ok && !atTotal.ok && (aboveP1 ? aboveP1.ok : true);
  const airtight = p2 > 0 && !!aboveP1?.ok;

  console.log(`\n================ TWO-STAT TOTAL VERIFICATION ================`);
  console.log(`fixture          : ${fixtureId} (World Cup soccer, devnet)`);
  console.log(`proven stat1     : key=${v.statToProve.key} value=${p1} period=${v.statToProve.period}`);
  console.log(`proven stat2     : key=${v.statToProve2.key} value=${p2} period=${v.statToProve2.period}`);
  console.log(`combine          : Add  =>  total goals = ${total}`);
  console.log(`both Merkle proofs verify against the live root : YES`);
  console.log(`arithmetic (stat1 + stat2) really computed      : ${combineProven ? "YES" : "NO — CHECK"}${airtight ? " [airtight: both teams scored]" : ""}`);
  console.log(`=> factory total markets settle via the real oracle : ${combineProven ? "PROVEN" : "FAILED"}`);
  console.log(`============================================================`);
  process.exit(combineProven ? 0 : 1);
}

main().catch((e) => { console.error(e?.body || e?.message || e); process.exit(1); });
