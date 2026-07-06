/**
 * Fund a tester wallet with the seed markets' collateral token so they can trade
 * in the UI. Mint authority = the deploy wallet (ANCHOR_WALLET), which also seeded
 * the demo markets.
 *
 *   ANCHOR_PROVIDER_URL=<helius devnet> ANCHOR_WALLET=<id.json> \
 *   npx tsx scripts/fund_wallet.ts <recipient> <mint> [whole-token-amount]
 */
import * as anchor from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";

const USDC = 1_000_000; // 6dp

async function main() {
  const recipient = new PublicKey(process.argv[2] ?? "");
  const mint = new PublicKey(process.argv[3] ?? "");
  const amount = Number(process.argv[4] ?? 200_000);

  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const payer = (provider.wallet as anchor.Wallet).payer;
  const conn = provider.connection;

  const ata = await getOrCreateAssociatedTokenAccount(conn, payer, mint, recipient);
  const sig = await mintTo(conn, payer, mint, ata.address, payer, amount * USDC);
  console.log(`[fund] minted ${amount.toLocaleString()} tokens (${mint.toBase58()})`);
  console.log(`[fund] -> ${recipient.toBase58()}  ata ${ata.address.toBase58()}`);
  console.log(`[fund] tx https://explorer.solana.com/tx/${sig}?cluster=devnet`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
