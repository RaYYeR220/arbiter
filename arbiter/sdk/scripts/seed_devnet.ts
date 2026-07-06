/**
 * Seed a spread of demo markets on devnet so the UI grid looks alive: one shared
 * throwaway collateral mint, several markets across World Cup fixtures with
 * varied stats/thresholds/fees, plus a few buys to move prices off 50/50.
 *
 *   ANCHOR_PROVIDER_URL=<helius devnet> ANCHOR_WALLET=<id.json> \
 *   npx tsx scripts/seed_devnet.ts
 */
import * as anchor from "@coral-xyz/anchor";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { ArbiterClient, resolveConfig, Side, Comparison, Combine, type ComparisonArg, type CombineArg } from "../src/index.js";

const USDC = 1_000_000; // 6dp
const HOUR = 3600;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Seed {
  fixtureId: number;
  statKey: number;
  statPeriod: number;
  statKey2?: number;
  statPeriod2?: number;
  combine?: CombineArg;
  comparison: ComparisonArg;
  threshold: number;
  feeBps: number;
  funding: number; // whole tokens
  /** Opening YES probability in bps (100..9900). Seeds the price off 50/50. */
  openingYesBps: number;
  resolveInHours: number;
  buys: { side: "yes" | "no"; amount: number }[];
}

const SEEDS: Seed[] = [
  // Argentina vs Brazil — Argentina goals Over 1.5, opens ~62%
  { fixtureId: 70000001, statKey: 1, statPeriod: 0, comparison: Comparison.greaterThan(), threshold: 1, feeBps: 100, funding: 2000, openingYesBps: 6000, resolveInHours: 6, buys: [{ side: "yes", amount: 300 }] },
  // Argentina vs Brazil — TOTAL goals Over 2.5 (P1+P2 goals), opens ~55%
  { fixtureId: 70000001, statKey: 1, statPeriod: 0, statKey2: 2, statPeriod2: 0, combine: Combine.add(), comparison: Comparison.greaterThan(), threshold: 2, feeBps: 100, funding: 2500, openingYesBps: 5500, resolveInHours: 6, buys: [{ side: "yes", amount: 200 }] },
  // France vs England — England goals Under 0.5 (clean sheet against France), opens ~30%
  { fixtureId: 70000002, statKey: 2, statPeriod: 0, comparison: Comparison.lessThan(), threshold: 1, feeBps: 150, funding: 1500, openingYesBps: 3200, resolveInHours: 9, buys: [{ side: "no", amount: 250 }] },
  // Spain vs Germany — Spain first-half corners Over 4.5, opens ~52%
  { fixtureId: 70000003, statKey: 7, statPeriod: 1, comparison: Comparison.greaterThan(), threshold: 4, feeBps: 100, funding: 1200, openingYesBps: 5200, resolveInHours: 14, buys: [{ side: "no", amount: 150 }] },
  // Netherlands vs Morocco — Netherlands corners Over 4.5, opens ~58%
  { fixtureId: 18172280, statKey: 7, statPeriod: 0, comparison: Comparison.greaterThan(), threshold: 4, feeBps: 80, funding: 1000, openingYesBps: 5800, resolveInHours: 20, buys: [{ side: "yes", amount: 120 }] },
  // USA vs Bosnia — USA goals Over 0.5 (to score), opens ~72%
  { fixtureId: 18172379, statKey: 1, statPeriod: 0, comparison: Comparison.greaterThan(), threshold: 0, feeBps: 100, funding: 800, openingYesBps: 7000, resolveInHours: 30, buys: [{ side: "yes", amount: 150 }] },
  // Portugal vs Netherlands — Portugal goals Under 2.5, opens ~67%
  { fixtureId: 70000004, statKey: 1, statPeriod: 0, comparison: Comparison.lessThan(), threshold: 3, feeBps: 120, funding: 1400, openingYesBps: 6700, resolveInHours: 42, buys: [{ side: "yes", amount: 200 }] },
];

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const payer = (provider.wallet as anchor.Wallet).payer;
  const conn = provider.connection;
  const ex = (s: string) => `https://explorer.solana.com/address/${s}?cluster=devnet`;

  const mint = await createMint(conn, payer, payer.publicKey, null, 6);
  const ata = await getOrCreateAssociatedTokenAccount(conn, payer, mint, payer.publicKey);
  await mintTo(conn, payer, mint, ata.address, payer, 50_000_000 * USDC);
  console.log(`[seed] COLLATERAL_MINT=${mint.toBase58()}`);
  await sleep(3000);

  const arbiter = new ArbiterClient(provider, resolveConfig("devnet", { usdcMint: mint }));
  const now = Math.floor(Date.now() / 1000);

  let i = 0;
  for (const s of SEEDS) {
    i++;
    const marketId = BigInt(now * 1000 + i);
    try {
      const { market } = await arbiter.createMarket({
        marketId,
        fixtureId: s.fixtureId,
        statKey: s.statKey,
        statPeriod: s.statPeriod,
        statKey2: s.statKey2 ?? null,
        statPeriod2: s.statPeriod2 ?? 0,
        combine: s.combine ?? null,
        comparison: s.comparison,
        threshold: s.threshold,
        resolveTime: now + s.resolveInHours * HOUR,
        feeBps: s.feeBps,
        funding: s.funding * USDC,
        openingYesBps: s.openingYesBps,
        collateralMint: mint,
      });
      console.log(`[seed] #${i} fixture ${s.fixtureId} -> ${market.toBase58()} ${ex(market.toBase58())}`);
      await sleep(2500);
      for (const b of s.buys) {
        try {
          await arbiter.buy(market, b.side === "yes" ? Side.yes() : Side.no(), b.amount * USDC);
          await sleep(2500);
        } catch (e) {
          console.error(`[seed]   buy ${b.side} ${b.amount} skipped: ${(e as Error).message.slice(0, 60)}`);
        }
      }
    } catch (e) {
      console.error(`[seed] #${i} fixture ${s.fixtureId} FAILED: ${(e as Error).message.slice(0, 80)}`);
    }
    await sleep(3000);
  }
  console.log(`[seed] done — COLLATERAL_MINT=${mint.toBase58()}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
