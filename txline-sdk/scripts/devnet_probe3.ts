/** Probe #3: reuse persisted session; dump raw snapshot/historical shapes for a
 * WC fixture and try to fetch a real stat-validation proof. */
import * as anchor from "@coral-xyz/anchor";
import { resolveConfig } from "../src/config.js";
import { getTxoracleProgram } from "../src/onchain/program.js";
import { TxlineRestClient } from "../src/rest/client.js";
import { fetchStatValidation } from "../src/verify/proofs.js";
import { loadOrCreateSession } from "./devnet_probe2.js";

const FX = 18172280; // Netherlands v Morocco

async function main() {
  const config = resolveConfig("devnet");
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = getTxoracleProgram(config, provider);
  const payer = (provider.wallet as anchor.Wallet).payer;
  const session = await loadOrCreateSession(config, program, payer);
  const client = new TxlineRestClient(session);

  for (const path of [`/api/scores/snapshot/${FX}`, `/api/scores/historical/${FX}`]) {
    try {
      const r = await client.get<any>(path);
      const kind = Array.isArray(r) ? `array[${r.length}]` : typeof r;
      console.log(`\n=== ${path} -> ${kind} ===`);
      const arr = Array.isArray(r) ? r : r?.updates ?? r?.data ?? r?.records ?? [];
      const list = Array.isArray(arr) ? arr : [];
      const withStats = list.filter((x: any) => x?.Stats && Object.keys(x.Stats).length);
      console.log(`  records=${list.length} withStats=${withStats.length}`);
      if (!Array.isArray(r)) console.log(`  raw keys: ${Object.keys(r || {}).join(",")} | sample: ${JSON.stringify(r).slice(0, 400)}`);
      for (const x of withStats.slice(-4))
        console.log(`  seq=${x.Seq} ts=${x.Ts} state=${x.GameState} Stats=${JSON.stringify(x.Stats)}`);
    } catch (e: any) {
      console.log(`${path} ERR ${e?.status ?? ""} ${e?.message ?? e}`);
    }
  }

  // Try a stat-validation proof on a handful of (seq, statKey=1 P1 goals)
  console.log(`\n=== stat-validation attempts (statKey=1 P1 goals) ===`);
  for (const seq of [400, 500, 600, 700, 707]) {
    try {
      const v = await fetchStatValidation(client, { fixtureId: FX, seq, statKey: 1 });
      console.log(`  seq=${seq} OK ts=${v.ts} stat=${JSON.stringify(v.statToProve)} proofLens=[sub:${v.subTreeProof?.length},main:${v.mainTreeProof?.length},stat:${v.statProof?.length}]`);
    } catch (e: any) {
      console.log(`  seq=${seq} ERR ${e?.status ?? ""} ${(e?.message ?? "").slice(0, 120)}`);
    }
  }
}

main().catch((e) => { console.error(e?.response?.data || e?.message || e); process.exit(1); });
