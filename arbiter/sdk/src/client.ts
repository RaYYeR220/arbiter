import { Program, type Provider } from "@coral-xyz/anchor";
import BN from "bn.js";
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
} from "@solana/web3.js";
import {
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  buildValidateStatInputs,
  type StatValidationResponse,
  type ValidateStatInputs,
} from "@superteam/txline-sdk";

import idl from "./idl/arbiter.json" with { type: "json" };
import type { Arbiter } from "./idl/arbiter.js";
import type { ArbiterConfig } from "./config.js";
import { dailyScoresRootsPda, marketPda, positionPda, vaultPda } from "./pdas.js";
import {
  type CreateMarketParams,
  type MarketAccount,
  type PositionAccount,
  type SideArg,
} from "./types.js";

function isInputs(x: StatValidationResponse | ValidateStatInputs): x is ValidateStatInputs {
  return (x as ValidateStatInputs).fixtureSummary !== undefined;
}

/** High-level client for the Arbiter settlement market. */
export class ArbiterClient {
  readonly program: Program<Arbiter>;
  readonly config: ArbiterConfig;

  constructor(provider: Provider, config: ArbiterConfig) {
    this.program = new Program<Arbiter>(idl as Arbiter, provider);
    this.config = config;
  }

  get programId(): PublicKey {
    return this.config.programId;
  }

  private get wallet(): PublicKey {
    const pk = (this.program.provider as { publicKey?: PublicKey }).publicKey
      ?? (this.program.provider as { wallet?: { publicKey: PublicKey } }).wallet?.publicKey;
    if (!pk) throw new Error("provider has no wallet public key");
    return pk;
  }

  marketAddress(creator: PublicKey, marketId: bigint | number | BN): PublicKey {
    return marketPda(this.programId, creator, marketId);
  }

  // --- Mutations --------------------------------------------------------

  async createMarket(
    params: CreateMarketParams,
  ): Promise<{ market: PublicKey; signature: string }> {
    const creator = this.wallet;
    const marketId = new BN(params.marketId.toString());
    const market = marketPda(this.programId, creator, marketId);
    const vault = vaultPda(this.programId, market);
    const collateralMint = params.collateralMint ?? this.config.usdcMint;
    const creatorTokenAccount = getAssociatedTokenAddressSync(collateralMint, creator);

    const signature = await this.program.methods
      .createMarket({
        marketId,
        oracleProgram: this.config.oracleProgram,
        fixtureId: new BN(params.fixtureId.toString()),
        statKey: params.statKey,
        statPeriod: params.statPeriod,
        statKey2: params.statKey2 ?? null,
        statPeriod2: params.statPeriod2 ?? 0,
        combine: params.combine ?? null,
        comparison: params.comparison,
        threshold: params.threshold,
        resolveTime: new BN(params.resolveTime.toString()),
        feeBps: params.feeBps,
        funding: new BN(params.funding.toString()),
        openingYesBps: params.openingYesBps ?? 0,
      })
      .accountsPartial({
        creator,
        market,
        vault,
        collateralMint,
        creatorTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    return { market, signature };
  }

  private async tradeAccounts(market: PublicKey) {
    const trader = this.wallet;
    const m = await this.fetchMarket(market);
    return {
      trader,
      market,
      vault: m.vault,
      traderTokenAccount: getAssociatedTokenAddressSync(m.collateralMint, trader),
      position: positionPda(this.programId, market, trader),
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    };
  }

  async buy(
    market: PublicKey,
    side: SideArg,
    amountIn: bigint | number | BN,
    minSharesOut: bigint | number | BN = 0,
  ): Promise<string> {
    return this.program.methods
      .buy(side, new BN(amountIn.toString()), new BN(minSharesOut.toString()))
      .accountsPartial(await this.tradeAccounts(market))
      .rpc();
  }

  async sell(
    market: PublicKey,
    side: SideArg,
    sharesIn: bigint | number | BN,
    minAmountOut: bigint | number | BN = 0,
  ): Promise<string> {
    return this.program.methods
      .sell(side, new BN(sharesIn.toString()), new BN(minAmountOut.toString()))
      .accountsPartial(await this.tradeAccounts(market))
      .rpc();
  }

  /**
   * Trustlessly resolve a market with a TxLINE Merkle proof. Pass either a raw
   * `stat-validation` API response or pre-built {@link ValidateStatInputs}.
   */
  async settle(
    market: PublicKey,
    claimedOutcome: SideArg,
    proof: StatValidationResponse | ValidateStatInputs,
  ): Promise<string> {
    const inputs = isInputs(proof) ? proof : buildValidateStatInputs(proof);
    const m = await this.fetchMarket(market);
    const dailyScoresMerkleRoots = dailyScoresRootsPda(
      m.oracleProgram,
      inputs.ts.toNumber(),
    );
    // For a total/combined market the pinned combine operator MUST be forwarded
    // (the program requires op == Some(combine) whenever stat_key2 is set); a
    // single-stat market forwards null. The operator is authoritative from the
    // market, not the proof — its Anchor encoding matches txoracle BinaryExpression.
    const op =
      m.combine == null ? null : "add" in m.combine ? { add: {} } : { subtract: {} };
    return this.program.methods
      .settle(
        claimedOutcome,
        inputs.ts,
        inputs.fixtureSummary as never,
        inputs.fixtureProof as never,
        inputs.mainTreeProof as never,
        inputs.stat1 as never,
        inputs.stat2 as never,
        op as never,
      )
      .accountsPartial({
        settler: this.wallet,
        market,
        dailyScoresMerkleRoots,
        oracleProgram: m.oracleProgram,
      })
      // Merkle verification inside validate_stat is compute-heavy — a two-stat
      // (total) proof alone consumes ~240k CU, past the 200k default. Request
      // headroom so both single- and two-stat settlements fit.
      .preInstructions([ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 })])
      .rpc();
  }

  async claim(market: PublicKey): Promise<string> {
    const claimant = this.wallet;
    const m = await this.fetchMarket(market);
    return this.program.methods
      .claim()
      .accountsPartial({
        claimant,
        market,
        vault: m.vault,
        position: positionPda(this.programId, market, claimant),
        claimantTokenAccount: getAssociatedTokenAddressSync(m.collateralMint, claimant),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();
  }

  // --- Reads ------------------------------------------------------------

  async fetchMarket(market: PublicKey): Promise<MarketAccount> {
    return (await this.program.account.market.fetch(market)) as unknown as MarketAccount;
  }

  async fetchPosition(
    market: PublicKey,
    owner: PublicKey,
  ): Promise<PositionAccount | null> {
    const pda = positionPda(this.programId, market, owner);
    const acc = await this.program.account.position.fetchNullable(pda);
    return acc as unknown as PositionAccount | null;
  }

  /** All markets currently on-chain. */
  async allMarkets(): Promise<{ address: PublicKey; account: MarketAccount }[]> {
    const rows = await this.program.account.market.all();
    return rows.map((r) => ({
      address: r.publicKey,
      account: r.account as unknown as MarketAccount,
    }));
  }
}
