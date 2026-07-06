import { PublicKey } from "@solana/web3.js";

export type Network = "devnet" | "mainnet";

export interface ArbiterConfig {
  network: Network;
  /** Deployed Arbiter program id (same on all nets via declare_id). */
  programId: PublicKey;
  /** TxLINE txoracle program a market pins as its verifier. */
  oracleProgram: PublicKey;
  /** Default collateral mint (USDC). Markets may use any SPL mint. */
  usdcMint: PublicKey;
}

const ARBITER_PROGRAM_ID = new PublicKey(
  "5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY",
);

export const NETWORKS: Record<Network, ArbiterConfig> = {
  devnet: {
    network: "devnet",
    programId: ARBITER_PROGRAM_ID,
    oracleProgram: new PublicKey("6pW64gN1s2uqjHkn1unFeEjAwJkPGHoppGvS715wyP2J"),
    // Circle devnet USDC (faucet: faucet.circle.com). Override per market as needed.
    usdcMint: new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"),
  },
  mainnet: {
    network: "mainnet",
    programId: ARBITER_PROGRAM_ID,
    oracleProgram: new PublicKey("9ExbZjAapQww1vfcisDmrngPinHTEfpjYRWMunJgcKaA"),
    usdcMint: new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
  },
};

export function resolveConfig(
  network: Network = "devnet",
  overrides: Partial<ArbiterConfig> = {},
): ArbiterConfig {
  return { ...NETWORKS[network], ...overrides };
}
