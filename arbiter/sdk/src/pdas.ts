import BN from "bn.js";
import { PublicKey } from "@solana/web3.js";

const MARKET_SEED = Buffer.from("market");
const VAULT_SEED = Buffer.from("vault");
const POSITION_SEED = Buffer.from("position");

export function marketPda(
  programId: PublicKey,
  creator: PublicKey,
  marketId: bigint | number | BN,
): PublicKey {
  const id = BN.isBN(marketId) ? marketId : new BN(marketId.toString());
  return PublicKey.findProgramAddressSync(
    [MARKET_SEED, creator.toBuffer(), id.toArrayLike(Buffer, "le", 8)],
    programId,
  )[0];
}

export function vaultPda(programId: PublicKey, market: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [VAULT_SEED, market.toBuffer()],
    programId,
  )[0];
}

export function positionPda(
  programId: PublicKey,
  market: PublicKey,
  owner: PublicKey,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [POSITION_SEED, market.toBuffer(), owner.toBuffer()],
    programId,
  )[0];
}

/** txoracle daily_scores_roots PDA for a batch timestamp (ms). */
export function dailyScoresRootsPda(
  oracleProgram: PublicKey,
  tsMs: number,
): PublicKey {
  const epochDay = Math.floor(tsMs / 86_400_000);
  const seed = Buffer.from([epochDay & 0xff, (epochDay >> 8) & 0xff]);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("daily_scores_roots"), seed],
    oracleProgram,
  )[0];
}
