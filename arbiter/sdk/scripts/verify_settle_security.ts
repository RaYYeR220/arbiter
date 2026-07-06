/**
 * SECURITY + TWO-STAT TRANSCRIPT: prove that `settle` now enforces the oracle's
 * predicate result, and that a total (two-stat, Add) market settles against the
 * live txoracle.
 *
 * The deployed `validate_stat` returns a bool via set_return_data and does NOT
 * revert on a false predicate. Before the fix, `settle` ignored that return, so
 * the losing side could resolve the market to itself. This drives BOTH sides on
 * a market whose YES predicate is FALSE:
 *   - settle YES (total > 2, but total = 2 → FALSE) must now FAIL (PredicateFailed)
 *   - settle NO  (¬P = total < 3 → TRUE)           must succeed → market RESOLVED NO
 *
 * Uses fixture 18172280 (Netherlands v Morocco, 1-1 → total goals = 2), so the
 * total = P1 + P2 = 2 genuinely exercises the two-stat Add path.
 *
 *   ANCHOR_PROVIDER_URL=<devnet rpc> ANCHOR_WALLET=<id.json> \
 *   npx tsx scripts/verify_settle_security.ts
 */
import * as anchor from "@coral-xyz/anchor";
import { existsSync, readFileSync } from "node:fs";
import { ComputeBudgetProgram, Transaction } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import {
  TxlineSession, TxlineRestClient, fetchStatValidation, buildValidateStatInputs,
  buildValidateStatIx, getTxoracleProgram, resolveConfig as resolveTxlineConfig,
  BinaryExpressions, gt, type TraderPredicate, type ValidateStatInputs,
} from "@superteam/txline-sdk";
import { ArbiterClient, resolveConfig as resolveArbiterConfig, Side, Comparison, Combine } from "../src/index.js";

const USDC = 1_000_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const txEx = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`;
const SESSION_FILE = new URL("../../../txline-sdk/.devnet-session.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const statsOf = (x: any) => x?.Stats ?? x?.stats;
const seqOf = (x: any) => (x?.Seq ?? x?.seq) as number;

async function main() {
  const fixtureId = Number(process.argv[2] ?? 18172280); // Netherlands v Morocco, 1-1
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const payer = (provider.wallet as anchor.Wallet).payer;
  const conn = provider.connection;

  const txlineConfig = resolveTxlineConfig("devnet");
  if (!existsSync(SESSION_FILE)) throw new Error(`no session at ${SESSION_FILE}`);
  const session = TxlineSession.fromTokens(txlineConfig, JSON.parse(readFileSync(SESSION_FILE, "utf8")));
  const rest = new TxlineRestClient(session);
  const txoracle = getTxoracleProgram(txlineConfig, provider);
  console.log(`[sec] wallet=${payer.publicKey.toBase58()} rpc=${conn.rpcEndpoint} fixture=${fixtureId}`);

  async function sim(inp: ValidateStatInputs, pred: TraderPredicate) {
    const ix = await buildValidateStatIx(txoracle, txlineConfig, inp, pred, BinaryExpressions.add());
    const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 })).add(ix);
    tx.feePayer = payer.publicKey;
    tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
    return !(await conn.simulateTransaction(tx)).value.err;
  }

  // 1. Find a currently-anchored two-stat proof (P1 goals + P2 goals), both > 0.
  let snap: any[] = [];
  try { snap = await rest.scoresSnapshot(fixtureId); } catch {}
  if (!snap.length) { try { snap = await rest.scoresUpdates(fixtureId); } catch {} }
  const seqs = [...new Set(snap.filter((r) => { const s = statsOf(r); return s && Object.keys(s).length; }).map(seqOf).filter(Number.isFinite))].sort((a, b) => b - a);
  let proof: any = null, inputs: ValidateStatInputs | null = null;
  for (const seq of seqs.slice(0, 40)) {
    let v; try { v = await fetchStatValidation(rest, { fixtureId, seq, statKey: 1, statKey2: 2 }); } catch { continue; }
    if (!v?.statProof?.length || !v.statToProve2 || !v.statProof2?.length) continue;
    const inp = buildValidateStatInputs(v);
    if (await sim(inp, gt(-1))) { proof = v; inputs = inp; if (v.statToProve.value > 0 && v.statToProve2.value > 0) break; }
  }
  if (!proof || !inputs) throw new Error("no anchored two-stat proof found for fixture");
  const p1 = proof.statToProve.value, p2 = proof.statToProve2.value, total = p1 + p2;
  console.log(`[sec] anchored two-stat proof: P1 goals=${p1} + P2 goals=${p2} = total ${total}  ts=${proof.ts}`);

  // 2. Total market "Over 2.5" -> YES = total > 2. With total=2, YES is FALSE.
  const threshold = 2;
  const mint = await createMint(conn, payer, payer.publicKey, null, 6);
  const ata = await getOrCreateAssociatedTokenAccount(conn, payer, mint, payer.publicKey);
  await mintTo(conn, payer, mint, ata.address, payer, 10_000 * USDC);
  await sleep(2000);
  const arbiter = new ArbiterClient(provider, resolveArbiterConfig("devnet", { usdcMint: mint }));
  const resolveTime = Math.floor(proof.ts / 1000) - 60; // historical: settle allowed now
  const { market, signature: createSig } = await arbiter.createMarket({
    marketId: BigInt(Date.now()),
    fixtureId, statKey: 1, statPeriod: proof.statToProve.period,
    statKey2: 2, statPeriod2: proof.statToProve2.period, combine: Combine.add(),
    comparison: Comparison.greaterThan(), threshold,
    resolveTime, feeBps: 100, funding: 1000 * USDC, openingYesBps: 5000, collateralMint: mint,
  });
  console.log(`[sec] market ${market.toBase58()} — "Total goals Over 2.5" (YES = total>2)`);
  console.log(`[sec] CREATE ${txEx(createSig)}`);
  await sleep(3000);

  // 3. THE EXPLOIT (now blocked): settle YES, whose predicate is FALSE.
  let yesRejected = false, yesErr = "";
  try {
    const sig = await arbiter.settle(market, Side.yes(), proof);
    console.log(`[sec] !!! settle YES SUCCEEDED — VULNERABLE !!! ${txEx(sig)}`);
  } catch (e) {
    yesErr = (e as Error).message ?? String(e);
    yesRejected = /PredicateFailed|6021|0x1785/i.test(yesErr);
    console.log(`[sec] settle YES REJECTED ${yesRejected ? "(PredicateFailed ✓)" : "(?" + yesErr.slice(0, 60) + ")"}`);
  }
  await sleep(2000);

  // 4. The honest settle: NO, whose predicate ¬P = total < 3 is TRUE.
  const noSig = await arbiter.settle(market, Side.no(), proof);
  console.log(`[sec] settle NO ${txEx(noSig)}`);
  await sleep(3000);
  const m = await arbiter.fetchMarket(market);
  const resolved = (m.status as any).resolved !== undefined;
  const outcome = m.outcome && "no" in (m.outcome as any) ? "NO" : m.outcome && "yes" in (m.outcome as any) ? "YES" : "none";

  console.log(`\n============ SETTLE SECURITY + TWO-STAT TRANSCRIPT ============`);
  console.log(`fixture / result : ${fixtureId} — total goals = ${total} (P1 ${p1} + P2 ${p2}, Add)`);
  console.log(`market           : ${market.toBase58()}  "Total goals Over 2.5"`);
  console.log(`settle YES (P false, total>2): ${yesRejected ? "REJECTED ✓ PredicateFailed" : "NOT rejected — CHECK: " + yesErr.slice(0, 70)}`);
  console.log(`settle NO  (¬P true, total<3): ACCEPTED → status ${resolved ? "RESOLVED" : "OPEN"} / outcome ${outcome}`);
  console.log(`two-stat Add settles on live oracle : ${resolved && outcome === "NO" ? "PROVEN" : "CHECK"}`);
  console.log(`losing side can force settlement     : ${yesRejected ? "NO (fixed)" : "YES — VULNERABLE"}`);
  console.log(`create : ${createSig}`);
  console.log(`settleNO: ${noSig}`);
  console.log(`==============================================================`);
  process.exit(yesRejected && resolved && outcome === "NO" ? 0 : 1);
}

main().catch((e) => { console.error(e?.response?.data || e?.body || e?.message || e); process.exit(1); });
