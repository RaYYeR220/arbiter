/**
 * Live devnet demo of the Arbiter market lifecycle via the SDK (create -> buy
 * -> sell) against the deployed program. Uses a throwaway test mint so it needs
 * no external faucet beyond devnet SOL.
 *
 *   ANCHOR_PROVIDER_URL=<helius devnet> ANCHOR_WALLET=<id.json> \
 *   npx tsx scripts/devnet_demo.ts
 */
import * as anchor from "@coral-xyz/anchor";
import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} from "@solana/spl-token";
import { ArbiterClient, resolveConfig, Side, Comparison } from "../src/index.js";

const USDC = 1_000_000; // 6dp

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const payer = (provider.wallet as anchor.Wallet).payer;
  const conn = provider.connection;
  const ex = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

  // throwaway collateral mint + balance
  const mint = await createMint(conn, payer, payer.publicKey, null, 6);
  const ata = await getOrCreateAssociatedTokenAccount(conn, payer, mint, payer.publicKey);
  await mintTo(conn, payer, mint, ata.address, payer, 1_000_000 * USDC);
  console.log(`[demo] test mint ${mint.toBase58()}`);

  const arbiter = new ArbiterClient(provider, resolveConfig("devnet", { usdcMint: mint }));

  const marketId = BigInt(Math.floor(Date.now() / 1000));
  const resolveTime = Math.floor(Date.now() / 1000) + 86_400; // +1 day

  const { market, signature } = await arbiter.createMarket({
    marketId,
    fixtureId: 18172280, // Netherlands v Morocco (devnet WC)
    statKey: 1, // Participant 1 total goals
    statPeriod: 0,
    comparison: Comparison.greaterThan(),
    threshold: 1, // "Netherlands score > 1 goal"
    resolveTime,
    feeBps: 100,
    funding: 1000 * USDC,
    collateralMint: mint,
  });
  console.log(`[demo] market ${market.toBase58()}`);
  console.log(`[demo] create  ${ex(signature)}`);

  const buyYes = await arbiter.buy(market, Side.yes(), 200 * USDC);
  console.log(`[demo] buy YES ${ex(buyYes)}`);
  const buyNo = await arbiter.buy(market, Side.no(), 100 * USDC);
  console.log(`[demo] buy NO  ${ex(buyNo)}`);

  const pos = await arbiter.fetchPosition(market, payer.publicKey);
  const half = pos!.yesShares.divn(2);
  const sellYes = await arbiter.sell(market, Side.yes(), BigInt(half.toString()));
  console.log(`[demo] sell YES ${ex(sellYes)}`);

  const m = await arbiter.fetchMarket(market);
  console.log(`[demo] state: reserves YES=${m.reserveYes} NO=${m.reserveNo} | supply YES=${m.supplyYes} NO=${m.supplyNo} | collateral=${m.collateral}`);
  console.log(`[demo] market explorer: https://explorer.solana.com/address/${market.toBase58()}?cluster=devnet`);
}

main().catch((e) => { console.error(e); process.exit(1); });
