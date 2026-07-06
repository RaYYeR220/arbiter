/**
 * AUTO-LISTING KEEPER: turn the live TxODDS book into on-chain Arbiter markets.
 *
 * For every upcoming World Cup fixture it reads the demargined odds feed, plans a
 * slate of total-goals Over/Under markets (opening odds seeded from the book —
 * see src/factory.ts), skips any that already exist on-chain (deterministic PDA),
 * and creates the rest. Idempotent: re-running only fills gaps.
 *
 *   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
 *   ANCHOR_WALLET=C:\Users\egori\.config\solana\id.json \
 *   npx tsx scripts/factory_run.ts
 *
 * Env knobs:
 *   DRY_RUN=1          plan only — read odds & print, touch no chain state
 *   COLLATERAL_MINT=<> reuse an existing mint (else a fresh demo mint is minted)
 *   MAX_FIXTURES=N     scan at most N fixtures with a book (default 8)
 *   MAX_PER_FIXTURE=N  markets per fixture (default 2)
 *   MAX_TOTAL=N        overall cap on markets created this run (default 10)
 *   DEMO=0             use true kick-off-derived resolve times (default: demo
 *                      timing = now + offset, so markets stay tradeable)
 *
 * Reuses the persisted TxLINE session at ../../txline-sdk/.devnet-session.json.
 */
import * as anchor from "@coral-xyz/anchor";
import { existsSync, readFileSync } from "node:fs";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import {
  TxlineSession,
  TxlineRestClient,
  resolveConfig as resolveTxlineConfig,
} from "@superteam/txline-sdk";
import {
  ArbiterClient,
  resolveConfig as resolveArbiterConfig,
  planTotalGoalsMarkets,
  readMatchConsensus,
  accountDedupeKey,
  type MarketPlan,
  type OddsRecord,
} from "../src/index.js";

const USDC = 1_000_000;
const WC_COMPETITION = 72;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const addrEx = (s: string) => `https://explorer.solana.com/address/${s}?cluster=devnet`;
const SESSION_FILE = new URL("../../../txline-sdk/.devnet-session.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const arr = (r: any): any[] => (Array.isArray(r) ? r : r?.updates ?? r?.data ?? []);

async function main() {
  const dryRun = process.env.DRY_RUN === "1";
  const demo = process.env.DEMO !== "0";
  const maxFixtures = Number(process.env.MAX_FIXTURES ?? 8);
  const maxPerFixture = Number(process.env.MAX_PER_FIXTURE ?? 2);
  const maxTotal = Number(process.env.MAX_TOTAL ?? 10);
  const fundingWhole = Number(process.env.FUNDING ?? 800);
  const nowSec = Math.floor(Date.now() / 1000);
  const HT_OFFSET = 60 * 60;
  const FT_OFFSET = 150 * 60;

  // --- TxLINE (odds source) ---------------------------------------------
  if (!existsSync(SESSION_FILE)) throw new Error(`no session file at ${SESSION_FILE}`);
  const txlineConfig = resolveTxlineConfig("devnet");
  const session = TxlineSession.fromTokens(txlineConfig, JSON.parse(readFileSync(SESSION_FILE, "utf8")));
  const rest = new TxlineRestClient(session);
  console.log(`[factory] mode=${dryRun ? "DRY-RUN (no chain writes)" : "LIVE"} demoTiming=${demo}`);

  const fixtures = await rest.fixturesSnapshot();
  const wc = fixtures.filter((f: any) => f.CompetitionId === WC_COMPETITION);
  console.log(`[factory] fixtures: ${fixtures.length} total, ${wc.length} World Cup (comp ${WC_COMPETITION})`);

  // Keep only fixtures that carry a book, most-recently-priced first.
  const booked: { fixture: any; odds: OddsRecord[] }[] = [];
  for (const f of wc) {
    const odds = arr(await rest.oddsSnapshot(f.FixtureId)) as OddsRecord[];
    if (odds.length) booked.push({ fixture: f, odds });
  }
  console.log(`[factory] ${booked.length} fixtures carry a demargined book\n`);

  // --- Plan (pure) -------------------------------------------------------
  const planned: { fixture: any; plan: MarketPlan }[] = [];
  for (const { fixture, odds } of booked.slice(0, maxFixtures)) {
    const plans = planTotalGoalsMarkets(
      { fixtureId: fixture.FixtureId, startTimeMs: fixture.StartTime },
      odds,
      { feeBps: 100, fundingWhole, maxPerFixture, nowSec, requireFutureKickoff: !demo },
    );
    if (demo) for (const p of plans) p.resolveTime = nowSec + (p.statPeriod === 1 ? HT_OFFSET : FT_OFFSET);
    const cons = readMatchConsensus(odds);
    const consStr = cons ? ` [1X2 ${(cons.homeBps / 100).toFixed(0)}/${(cons.drawBps / 100).toFixed(0)}/${(cons.awayBps / 100).toFixed(0)}]` : "";
    console.log(`  ${fixture.Participant1} v ${fixture.Participant2} (fx ${fixture.FixtureId})${consStr} -> ${plans.length} market(s)`);
    for (const p of plans) {
      console.log(`      ${p.label} · open YES ${(p.openingYesBps / 100).toFixed(1)}¢ · fund ${p.fundingWhole} · from ${p.source.superOddsType} line=${p.source.line}`);
      planned.push({ fixture, plan: p });
    }
  }
  console.log(`\n[factory] planned ${planned.length} market(s) across ${new Set(planned.map((x) => x.fixture.FixtureId)).size} fixtures`);
  if (dryRun) { console.log(`[factory] DRY-RUN — nothing written.`); return; }
  if (!planned.length) { console.log(`[factory] nothing to list.`); return; }

  // --- Chain: dedupe against existing, then create -----------------------
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const payer = (provider.wallet as anchor.Wallet).payer;
  const conn = provider.connection;
  console.log(`[factory] wallet=${payer.publicKey.toBase58()} rpc=${conn.rpcEndpoint}`);

  let mint: PublicKey;
  if (process.env.COLLATERAL_MINT) {
    mint = new PublicKey(process.env.COLLATERAL_MINT);
    console.log(`[factory] reusing collateral mint ${mint.toBase58()}`);
  } else {
    console.log(`[factory] minting a fresh demo collateral mint...`);
    mint = await createMint(conn, payer, payer.publicKey, null, 6);
    const ata = await getOrCreateAssociatedTokenAccount(conn, payer, mint, payer.publicKey);
    await mintTo(conn, payer, mint, ata.address, payer, 50_000_000 * USDC);
    console.log(`[factory] COLLATERAL_MINT=${mint.toBase58()}`);
    await sleep(2500);
  }

  const arbiter = new ArbiterClient(provider, resolveArbiterConfig("devnet", { usdcMint: mint }));
  const existing = new Set((await arbiter.allMarkets()).map((m) => accountDedupeKey(m.account as any)));
  console.log(`[factory] ${existing.size} markets already on-chain\n`);

  let created = 0, skipped = 0, failed = 0;
  const results: { plan: MarketPlan; market: string; sig: string }[] = [];
  for (const { fixture, plan } of planned) {
    if (created >= maxTotal) { console.log(`[factory] MAX_TOTAL=${maxTotal} reached — stopping.`); break; }
    if (existing.has(plan.dedupeKey)) { skipped++; console.log(`  · skip (exists) ${plan.label} — ${fixture.Participant1} v ${fixture.Participant2}`); continue; }
    try {
      const { market, signature } = await arbiter.createMarket({
        marketId: plan.marketId,
        fixtureId: plan.fixtureId,
        statKey: plan.statKey,
        statPeriod: plan.statPeriod,
        statKey2: plan.statKey2,
        statPeriod2: plan.statPeriod2,
        combine: plan.combine,
        comparison: plan.comparison,
        threshold: plan.threshold,
        resolveTime: plan.resolveTime,
        feeBps: plan.feeBps,
        funding: plan.fundingWhole * USDC,
        openingYesBps: plan.openingYesBps,
        collateralMint: mint,
      });
      created++;
      existing.add(plan.dedupeKey);
      results.push({ plan, market: market.toBase58(), sig: signature });
      console.log(`  ✓ ${plan.label} — ${fixture.Participant1} v ${fixture.Participant2}\n      ${addrEx(market.toBase58())}`);
      await sleep(3000);
    } catch (e) {
      failed++;
      const msg = (e as Error).message ?? String(e);
      console.error(`  ✗ ${plan.label} FAILED: ${msg.slice(0, 100)}`);
      await sleep(1500);
    }
  }

  console.log(`\n================ FACTORY RUN ================`);
  console.log(`collateral mint : ${mint.toBase58()}`);
  console.log(`created         : ${created}`);
  console.log(`skipped (exists): ${skipped}`);
  console.log(`failed          : ${failed}`);
  for (const r of results) console.log(`  ${r.plan.label}  ${r.market}`);
  console.log(`=============================================`);
}

main().catch((e) => { console.error(e?.response?.data || e?.body || e); process.exit(1); });
