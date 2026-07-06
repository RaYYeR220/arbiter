/**
 * Devnet probe: subscribe -> activate -> scan fixtures for scores data and
 * dump a sample record so we can pick (fixtureId, seq, statKey) for an
 * on-chain settlement demo.
 *
 *   ANCHOR_PROVIDER_URL=<helius devnet> ANCHOR_WALLET=./.devnet-wallet.json \
 *   TXLINE_NETWORK=devnet npx tsx scripts/devnet_probe.ts
 */
import * as anchor from "@coral-xyz/anchor";
import { resolveConfig, SERVICE_LEVEL } from "../src/config.js";
import { getTxoracleProgram } from "../src/onchain/program.js";
import { TxlineSession } from "../src/auth/session.js";
import { TxlineRestClient } from "../src/rest/client.js";

async function main() {
  const config = resolveConfig("devnet");
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = getTxoracleProgram(config, provider);
  const payer = (provider.wallet as anchor.Wallet).payer;

  console.log(`[probe] wallet ${payer.publicKey.toBase58()}`);
  const session = await TxlineSession.create({
    config,
    program,
    payer,
    serviceLevel: SERVICE_LEVEL.DELAYED_60S,
    durationWeeks: 4,
  });
  console.log("[probe] activated");
  const client = new TxlineRestClient(session);

  const fixtures = await client.fixturesSnapshot();
  console.log(`[probe] ${fixtures.length} fixtures`);

  for (const fx of fixtures) {
    const id = fx.FixtureId as number;
    let snap: any[] = [];
    let upd: any[] = [];
    try { snap = await client.scoresSnapshot(id); } catch (e: any) { /* none */ }
    try { upd = await client.scoresUpdates(id); } catch (e: any) { /* none */ }
    const n = (snap?.length ?? 0) + (upd?.length ?? 0);
    const tag = `${fx.Competition}: ${fx.Participant1} v ${fx.Participant2}`;
    if (n > 0) {
      console.log(`\n=== SCOREABLE [${id}] ${tag}  snap=${snap?.length} upd=${upd?.length} ===`);
      const sample = (snap && snap.length ? snap : upd).slice(0, 2);
      console.log(JSON.stringify(sample, null, 2).slice(0, 1500));
    } else {
      console.log(`- no scores [${id}] ${tag}`);
    }
  }
}

main().catch((e) => {
  console.error(e?.response?.data || e?.message || e);
  process.exit(1);
});
