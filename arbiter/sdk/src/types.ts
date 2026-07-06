import BN from "bn.js";
import type { PublicKey } from "@solana/web3.js";

/** Anchor enum encodings. */
export type SideArg = { yes: Record<string, never> } | { no: Record<string, never> };
export type ComparisonArg =
  | { greaterThan: Record<string, never> }
  | { lessThan: Record<string, never> };
/** How two stats combine in a total/combined market (e.g. P1 goals + P2 goals). */
export type CombineArg =
  | { add: Record<string, never> }
  | { subtract: Record<string, never> };

export const Side = {
  yes: (): SideArg => ({ yes: {} }),
  no: (): SideArg => ({ no: {} }),
} as const;

export const Comparison = {
  greaterThan: (): ComparisonArg => ({ greaterThan: {} }),
  lessThan: (): ComparisonArg => ({ lessThan: {} }),
} as const;

export const Combine = {
  add: (): CombineArg => ({ add: {} }),
  subtract: (): CombineArg => ({ subtract: {} }),
} as const;

export function sideIsYes(s: SideArg | { yes?: unknown }): boolean {
  return "yes" in s && (s as { yes?: unknown }).yes !== undefined;
}

export interface CreateMarketParams {
  /** Unique per creator. Defaults to a timestamp-derived id if omitted by the caller. */
  marketId: bigint | number | BN;
  fixtureId: bigint | number | BN;
  /** Encoded TxLINE stat key (see @superteam/txline-sdk encodings). */
  statKey: number;
  statPeriod: number;
  /** Optional second stat for a total/combined market (e.g. away goals). */
  statKey2?: number | null;
  statPeriod2?: number;
  /** How stat1 and stat2 combine; required iff statKey2 is set. */
  combine?: CombineArg | null;
  comparison: ComparisonArg;
  threshold: number;
  /** Unix seconds. Trading closes / settlement opens at this time. */
  resolveTime: bigint | number | BN;
  feeBps: number;
  /** Collateral base units (USDC 6dp) seeding AMM liquidity. */
  funding: bigint | number | BN;
  /** Opening YES probability in bps (100..9900). 0 / omitted = 50/50. */
  openingYesBps?: number;
  collateralMint?: PublicKey;
}

/** Decoded Market account (camelCase from the IDL). */
export interface MarketAccount {
  creator: PublicKey;
  marketId: BN;
  collateralMint: PublicKey;
  vault: PublicKey;
  oracleProgram: PublicKey;
  fixtureId: BN;
  statKey: number;
  statPeriod: number;
  statKey2: number | null;
  statPeriod2: number;
  combine: CombineArg | null;
  comparison: ComparisonArg;
  threshold: number;
  resolveTime: BN;
  feeBps: number;
  reserveYes: BN;
  reserveNo: BN;
  supplyYes: BN;
  supplyNo: BN;
  collateral: BN;
  status: { open?: unknown; resolved?: unknown };
  outcome: SideArg | null;
  bump: number;
  vaultBump: number;
}

export interface PositionAccount {
  market: PublicKey;
  owner: PublicKey;
  yesShares: BN;
  noShares: BN;
  bump: number;
}
