import type { PublicKey } from "@solana/web3.js";
import type { StatValidationResponse } from "@superteam/txline-sdk";
import type { ArbiterClient } from "./client.js";
import { Side } from "./types.js";
import type { MarketAccount } from "./types.js";

/**
 * Resolves a TxLINE `stat-validation` proof for a market that is ready to
 * settle, or null if none is available yet. Feed-specific (which `seq` carries
 * the final stat), so it is injected rather than hard-coded — the keeper core
 * stays deterministic and testable.
 */
export type ProofProvider = (
  market: MarketAccount,
  address: PublicKey,
) => Promise<StatValidationResponse | null>;

export interface KeeperOptions {
  /** Treat a market as resolvable once `now >= resolveTime + graceSec`. */
  graceSec?: number;
  /** Clock source (seconds). Override in tests. */
  nowSec?: () => number;
  log?: (msg: string) => void;
}

/** Does the market's over/under predicate hold for a proven stat value? */
export function predicateHolds(market: MarketAccount, value: number): boolean {
  return "greaterThan" in market.comparison
    ? value > market.threshold
    : value < market.threshold;
}

/**
 * Permissionless auto-settlement crank. For every open market past its resolve
 * time it fetches a proof, decides the winning side from the proven stat, and
 * submits `settle` — the on-chain `validate_stat` CPI is the final arbiter, so a
 * wrong guess simply reverts.
 */
export class SettlementKeeper {
  constructor(
    private readonly arbiter: ArbiterClient,
    private readonly proofProvider: ProofProvider,
    private readonly opts: KeeperOptions = {},
  ) {}

  private get log() {
    return this.opts.log ?? (() => {});
  }

  private now(): number {
    return this.opts.nowSec ? this.opts.nowSec() : Math.floor(Date.now() / 1000);
  }

  isResolvable(market: MarketAccount): boolean {
    const open = "open" in market.status;
    const due = this.now() >= market.resolveTime.toNumber() + (this.opts.graceSec ?? 0);
    return open && due;
  }

  /** Settle one market if a proof is available. Returns the tx signature or null. */
  async settleMarket(address: PublicKey, market: MarketAccount): Promise<string | null> {
    const proof = await this.proofProvider(market, address);
    if (!proof) return null;
    const value = proof.statToProve.value;
    const yesWins = predicateHolds(market, value);
    const sig = await this.arbiter.settle(
      address,
      yesWins ? Side.yes() : Side.no(),
      proof,
    );
    this.log(`settled ${address.toBase58()} -> ${yesWins ? "YES" : "NO"} (stat=${value}) ${sig}`);
    return sig;
  }

  /** One pass over all on-chain markets; settles every resolvable one. */
  async tick(): Promise<{ settled: number; attempted: number }> {
    const markets = await this.arbiter.allMarkets();
    let settled = 0;
    let attempted = 0;
    for (const { address, account } of markets) {
      if (!this.isResolvable(account)) continue;
      attempted++;
      try {
        const sig = await this.settleMarket(address, account);
        if (sig) settled++;
      } catch (e) {
        this.log(`settle failed ${address.toBase58()}: ${(e as Error).message}`);
      }
    }
    return { settled, attempted };
  }
}
