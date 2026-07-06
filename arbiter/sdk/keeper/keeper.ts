/**
 * Permissionless Arbiter settlement keeper. Watches open markets past their
 * resolve time, finds a TxLINE Merkle proof for the relevant stat, and submits
 * `settle` — fully trustless (the on-chain validate_stat CPI is the arbiter).
 *
 *   ANCHOR_PROVIDER_URL=<rpc> ANCHOR_WALLET=<keypair> \
 *   npx tsx keeper/keeper.ts
 *
 * Requires a persisted TxLINE session at ../../txline-sdk/.devnet-session.json
 * (created by the txline-sdk devnet scripts).
 */
import * as anchor from "@coral-xyz/anchor";
import { existsSync, readFileSync } from "node:fs";
import {
  resolveConfig as resolveTxline,
  TxlineSession,
  TxlineRestClient,
  fetchStatValidation,
} from "@superteam/txline-sdk";
import { ArbiterClient, resolveConfig, SettlementKeeper } from "../src/index.js";
import type { ProofProvider } from "../src/index.js";

const POLL_MS = 15_000;
const SESSION_PATH = new URL("../../../txline-sdk/.devnet-session.json", import.meta.url)
  .pathname.replace(/^\/([A-Za-z]:)/, "$1");

function loadTxline(): TxlineRestClient {
  const cfg = resolveTxline("devnet");
  if (!existsSync(SESSION_PATH)) {
    throw new Error(`No TxLINE session at ${SESSION_PATH}; run a txline-sdk devnet script first.`);
  }
  const tokens = JSON.parse(readFileSync(SESSION_PATH, "utf8"));
  return new TxlineRestClient(TxlineSession.fromTokens(cfg, tokens));
}

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const arbiter = new ArbiterClient(provider, resolveConfig("devnet"));
  const txline = loadTxline();

  // Feed-specific proof discovery: scan recent seqs for a proof whose batch ts
  // is at/after the market's resolve time (i.e. a settled-phase record).
  const proofProvider: ProofProvider = async (market) => {
    const fixtureId = market.fixtureId.toNumber();
    const statKey = market.statKey;
    const resolveTime = market.resolveTime.toNumber();
    let maxSeq = 0;
    try {
      const recs = await txline.scoresSnapshot(fixtureId);
      for (const r of recs as Array<{ Seq?: number }>) maxSeq = Math.max(maxSeq, r.Seq ?? 0);
    } catch { /* none */ }
    for (let seq = maxSeq; seq >= 0 && seq > maxSeq - 50; seq--) {
      try {
        const v = await fetchStatValidation(txline, { fixtureId, seq, statKey });
        if (v.ts >= resolveTime * 1000) return v;
      } catch { /* keep scanning */ }
    }
    return null;
  };

  const keeper = new SettlementKeeper(arbiter, proofProvider, {
    log: (m) => console.log(`[keeper] ${m}`),
  });

  console.log(`[keeper] watching markets on ${arbiter.programId.toBase58()} every ${POLL_MS / 1000}s`);
  for (;;) {
    try {
      const { settled, attempted } = await keeper.tick();
      if (attempted) console.log(`[keeper] tick: ${settled}/${attempted} settled`);
    } catch (e) {
      console.error(`[keeper] tick error: ${(e as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
