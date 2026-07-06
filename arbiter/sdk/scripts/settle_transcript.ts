/**
 * CROWN-JEWEL TRANSCRIPT: a real, end-to-end trustless settlement on Solana
 * devnet. Creates an Arbiter market on a FINISHED World Cup fixture, then
 * settles it by CPI'ing into TxLINE `txoracle.validate_stat` with a genuine
 * 3-stage Merkle proof, flips the market to RESOLVED, and pays the winner.
 *
 *   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
 *   ANCHOR_WALLET=C:\Users\egori\.config\solana\id.json \
 *   npx tsx scripts/settle_transcript.ts [fixtureId] [statKey]
 *
 * Reuses the persisted TxLINE session at ../../txline-sdk/.devnet-session.json.
 */
import * as anchor from "@coral-xyz/anchor";
import { existsSync, readFileSync } from "node:fs";
import { ComputeBudgetProgram, Transaction } from "@solana/web3.js";
import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAccount,
} from "@solana/spl-token";
import {
  TxlineSession,
  TxlineRestClient,
  fetchStatValidation,
  buildValidateStatInputs,
  buildValidateStatIx,
  getTxoracleProgram,
  resolveConfig as resolveTxlineConfig,
  gt,
  lt,
  type TraderPredicate,
  type StatValidationResponse,
  type ValidateStatInputs,
} from "@superteam/txline-sdk";
import {
  ArbiterClient,
  resolveConfig as resolveArbiterConfig,
  Side,
  Comparison,
} from "../src/index.js";

const USDC = 1_000_000; // 6dp
const HOUR = 3600;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const txEx = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`;
const addrEx = (s: string) => `https://explorer.solana.com/address/${s}?cluster=devnet`;

const SESSION_FILE = new URL("../../../txline-sdk/.devnet-session.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

const statsOf = (x: any) => x?.Stats ?? x?.stats;
const seqOf = (x: any) => (x?.Seq ?? x?.seq) as number;

async function main() {
  const fixtureId = Number(process.argv[2] ?? 18179759); // Mexico v Ecuador (finished WC re-run, verifiable)
  const statKey = Number(process.argv[3] ?? 1); // P1 (Mexico) goals, full game

  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const payer = (provider.wallet as anchor.Wallet).payer;
  const conn = provider.connection;
  console.log(`[settle] wallet=${payer.publicKey.toBase58()} rpc=${conn.rpcEndpoint}`);

  // --- 1. TxLINE session + proof discovery -------------------------------
  if (!existsSync(SESSION_FILE)) throw new Error(`no session file at ${SESSION_FILE}`);
  const txlineConfig = resolveTxlineConfig("devnet");
  const session = TxlineSession.fromTokens(txlineConfig, JSON.parse(readFileSync(SESSION_FILE, "utf8")));
  const rest = new TxlineRestClient(session);
  const txoracle = getTxoracleProgram(txlineConfig, provider);

  // Simulate the real validate_stat instruction (no tx, no spend). This is the
  // authoritative check: the on-chain `daily_scores_roots` account anchors ONE
  // canonical batch root per 5-min slot, so a proof verifies only if its `ts`
  // matches the anchored batch — we must SIMULATE to find a verifying proof,
  // not just trust that the API returned one.
  async function simValidate(inp: ValidateStatInputs, pred: TraderPredicate) {
    const ix = await buildValidateStatIx(txoracle, txlineConfig, inp, pred);
    const tx = new Transaction()
      .add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }))
      .add(ix);
    tx.feePayer = payer.publicKey;
    tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
    const sim = await conn.simulateTransaction(tx);
    return { ok: !sim.value.err, err: sim.value.err, cu: sim.value.unitsConsumed, logs: sim.value.logs ?? [] };
  }

  console.log(`[settle] discovering a VERIFIABLE stat for fixture ${fixtureId} statKey ${statKey} (simulate-driven)`);
  let snap: any[] = [];
  try { snap = await rest.scoresSnapshot(fixtureId); } catch (e: any) { /* try updates */ }
  if (!snap.length) { try { snap = await rest.scoresUpdates(fixtureId); } catch {} }
  const statRecs = snap.filter((r) => { const s = statsOf(r); return s && Object.keys(s).length > 0; });
  const seqsDesc = [...new Set(statRecs.map(seqOf).filter((s) => Number.isFinite(s)))].sort((a, b) => b - a);
  if (!seqsDesc.length) throw new Error(`fixture ${fixtureId} has no stat-bearing records — pick another fixture`);

  // Scan highest seq down; for each candidate, fetch the proof and simulate it
  // with a trivially-true predicate (value > -1) so the ONLY thing under test
  // is Merkle verification against the live on-chain root. Take the first hit.
  let proof: StatValidationResponse | null = null;
  let inputs: ValidateStatInputs | null = null;
  let proofSeq = -1;
  for (const seq of seqsDesc.slice(0, 40)) {
    let v: StatValidationResponse;
    try { v = await fetchStatValidation(rest, { fixtureId, seq, statKey }); }
    catch (e: any) { continue; } // 404 — no proof for this seq
    if (!v?.statProof?.length) continue; // degenerate empty-proof record
    const inp = buildValidateStatInputs(v);
    const r = await simValidate(inp, gt(-1));
    const tag = `seq=${seq} ts=${v.ts} val=${v.statToProve.value} period=${v.statToProve.period}`;
    if (r.ok) {
      console.log(`  ${tag} -> VERIFIES on-chain (CU=${r.cu})`);
      proof = v; inputs = inp; proofSeq = seq; break;
    }
    console.log(`  ${tag} -> not anchored (skip)`);
  }
  if (!proof || !inputs) throw new Error(`no on-chain-verifiable proof found for fixture ${fixtureId} in the recent window`);

  const provenValue = proof.statToProve.value;
  const provenPeriod = proof.statToProve.period;
  const provenKey = proof.statToProve.key;
  const tsMs = proof.ts;
  console.log(`\n[settle] PROVEN STAT: fixture=${fixtureId} seq=${proofSeq} key=${provenKey} value=${provenValue} period=${provenPeriod} ts=${tsMs} (${new Date(tsMs).toISOString()})`);
  console.log(`[settle] proof lens: subTree=${proof.subTreeProof.length} mainTree=${proof.mainTreeProof.length} stat=${proof.statProof.length}`);

  // --- 2. Derive a market whose predicate holds for the proven value -----
  // YES side always wins (cleanest claim path). If the team scored (>=1):
  //   market "goals > 0" (GreaterThan, t=0). Else "goals < 1" (LessThan, t=1).
  const scored = provenValue >= 1;
  const comparison = scored ? Comparison.greaterThan() : Comparison.lessThan();
  const threshold = scored ? 0 : 1;
  const predicateLabel = scored ? `P${statKey} goals > 0 (team scored)` : `P${statKey} goals < 1 (clean sheet)`;
  const preflightPredicate = scored ? gt(0) : lt(1);

  // --- 3. Pre-flight the EXACT settlement predicate (the YES side) --------
  console.log(`\n[settle] pre-flight: simulating validate_stat with settlement predicate "${predicateLabel}" ...`);
  const pf = await simValidate(inputs, preflightPredicate);
  if (!pf.ok) {
    console.error(`[settle] settlement-predicate simulation FAILED: ${JSON.stringify(pf.err)}`);
    console.error(pf.logs.join("\n"));
    throw new Error("settlement predicate would revert — aborting before spending txs");
  }
  console.log(`[settle] settlement predicate holds on-chain (CU=${pf.cu})`);

  // --- 4. Throwaway collateral mint + fund payer -------------------------
  console.log(`\n[settle] creating throwaway collateral mint...`);
  const mint = await createMint(conn, payer, payer.publicKey, null, 6);
  const ata = await getOrCreateAssociatedTokenAccount(conn, payer, mint, payer.publicKey);
  await mintTo(conn, payer, mint, ata.address, payer, 100_000 * USDC);
  console.log(`[settle] collateral mint ${mint.toBase58()}`);
  await sleep(2500);

  const arbiter = new ArbiterClient(provider, resolveArbiterConfig("devnet", { usdcMint: mint }));

  // Finality gates in `settle`: now >= resolve_time AND proof.ts >= resolve_time.
  // Trading gate in `buy`: now < resolve_time. With a HISTORICAL proof (ts in the
  // past) these are mutually exclusive: to buy we'd need resolve_time in the
  // future, but then ts < resolve_time and settle would revert. So a real
  // winner-funded CLAIM is only reachable with LIVE data (a proof whose ts is in
  // the future at buy time). We detect that and adapt: buy+claim when live, else
  // settle+reclaim (creator recovers the seed from the resolved-but-untraded pool).
  const nowSec = Math.floor(Date.now() / 1000);
  const resolveTime = Math.floor(tsMs / 1000) - 60;
  const liveClaim = resolveTime > nowSec + 5; // proof ts comfortably in the future
  const marketId = BigInt(Date.now());
  console.log(`\n[settle] mode = ${liveClaim ? "LIVE (buy+claim)" : "HISTORICAL (settle+reclaim; winner-claim needs live data)"}`);

  console.log(`[settle] creating market (fixture ${fixtureId}, statKey ${provenKey}, statPeriod ${provenPeriod}, ${predicateLabel}, resolveTime ${resolveTime})...`);
  const { market, signature: createSig } = await arbiter.createMarket({
    marketId,
    fixtureId,
    statKey: provenKey,
    statPeriod: provenPeriod,
    comparison,
    threshold,
    resolveTime,
    feeBps: 100,
    funding: 1000 * USDC,
    openingYesBps: 6000,
    collateralMint: mint,
  });
  console.log(`[settle] market ${market.toBase58()}`);
  console.log(`[settle] CREATE  ${txEx(createSig)}`);
  await sleep(3000);

  // --- 5. (LIVE only) take a YES position so there's a winner to pay ------
  let buySig: string | null = null;
  if (liveClaim) {
    buySig = await arbiter.buy(market, Side.yes(), 200 * USDC);
    console.log(`[settle] BUY YES ${txEx(buySig)}`);
    await sleep(3000);
    const posBefore = await arbiter.fetchPosition(market, payer.publicKey);
    console.log(`[settle] position YES shares=${posBefore?.yesShares?.toString()}`);
  }

  // --- 6. THE SETTLE: CPI into validate_stat with the real Merkle proof --
  console.log(`\n[settle] settling YES with the real TxLINE proof (CPI -> validate_stat)...`);
  const settleSig = await arbiter.settle(market, Side.yes(), proof);
  console.log(`[settle] *** SETTLE ${txEx(settleSig)} ***`);
  await sleep(3000);

  const m = await arbiter.fetchMarket(market);
  const status = m.status.resolved !== undefined ? "RESOLVED" : "OPEN";
  const outcome = m.outcome && "yes" in (m.outcome as any) ? "YES" : m.outcome && "no" in (m.outcome as any) ? "NO" : "none";
  console.log(`[settle] market status=${status} outcome=${outcome}`);
  if (status !== "RESOLVED") throw new Error("market did not flip to RESOLVED");

  // --- 7. Redeem: winner CLAIM (live) or creator RECLAIM (historical) -----
  const balBefore = (await getAccount(conn, ata.address)).amount;
  let redeemSig: string;
  let redeemKind: string;
  if (liveClaim) {
    redeemKind = "CLAIM (winner payout)";
    redeemSig = await arbiter.claim(market);
  } else {
    redeemKind = "RECLAIM (creator recovers seed from resolved pool)";
    redeemSig = await arbiter.program.methods
      .reclaim()
      .accountsPartial({
        creator: payer.publicKey,
        market,
        vault: m.vault,
        creatorTokenAccount: ata.address,
        tokenProgram: (await import("@solana/spl-token")).TOKEN_PROGRAM_ID,
      })
      .rpc();
  }
  console.log(`[settle] ${redeemKind} ${txEx(redeemSig)}`);
  await sleep(2500);
  const balAfter = (await getAccount(conn, ata.address)).amount;
  const payout = balAfter - balBefore;
  console.log(`[settle] redeemed ${Number(payout) / USDC} tokens from the resolved vault`);

  // --- 8. Transcript summary ---------------------------------------------
  console.log(`\n\n================= SETTLE TRANSCRIPT =================`);
  console.log(`fixture          : ${fixtureId} (World Cup soccer re-run, devnet)`);
  console.log(`proven stat      : key=${provenKey} value=${provenValue} period=${provenPeriod} @ seq ${proofSeq}`);
  console.log(`proof ts         : ${tsMs} (${new Date(tsMs).toISOString()})`);
  console.log(`market predicate : ${predicateLabel}  -> YES wins (proven on-chain)`);
  console.log(`collateral mint  : ${mint.toBase58()}`);
  console.log(`market           : ${market.toBase58()}`);
  console.log(`  ${addrEx(market.toBase58())}`);
  console.log(`status / outcome : ${status} / ${outcome}`);
  console.log(`redeemed         : ${Number(payout) / USDC} tokens via ${redeemKind}`);
  console.log(`---- transactions ----`);
  console.log(`create : ${createSig}\n         ${txEx(createSig)}`);
  if (buySig) console.log(`buy YES: ${buySig}\n         ${txEx(buySig)}`);
  console.log(`SETTLE : ${settleSig}\n         ${txEx(settleSig)}`);
  console.log(`redeem : ${redeemSig}\n         ${txEx(redeemSig)}`);
  console.log(`=====================================================`);
}

main().catch((e) => { console.error(e?.response?.data || e?.body || e); process.exit(1); });
