import * as anchor from "@coral-xyz/anchor";
import { Connection, Keypair } from "@solana/web3.js";
import { ArbiterClient, resolveConfig } from "../src/index.js";

async function main() {
  const url = process.argv[2] ?? "https://api.devnet.solana.com";
  const conn = new Connection(url, "confirmed");
  const wallet = new anchor.Wallet(Keypair.generate());
  const provider = new anchor.AnchorProvider(conn, wallet, {});
  const client = new ArbiterClient(provider, resolveConfig("devnet"));
  console.log("program:", client.programId.toBase58());

  const raw = await conn.getProgramAccounts(client.programId);
  console.log("raw program accounts:", raw.length, "sizes:", [...new Set(raw.map((r) => r.account.data.length))]);

  const all = await client.allMarkets();
  console.log("allMarkets decoded:", all.length);
  for (const m of all.slice(0, 4)) {
    console.log("  ", m.address.toBase58(), "statKey", m.account.statKey, "statKey2", m.account.statKey2, "resY", m.account.reserveYes.toString());
  }
}

main().catch((e) => {
  console.error("PROBE ERROR:", e?.message ?? e);
  process.exit(1);
});
