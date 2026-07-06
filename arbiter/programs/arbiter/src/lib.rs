use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
pub mod fpmm;
pub mod instructions;
pub mod state;

// Generates a typed CPI client + types from the vendored TxLINE oracle IDL at
// `idls/txoracle.json`. Used by `settle` to verify match data trustlessly.
declare_program!(txoracle);

use instructions::*;
use state::Side;
use txoracle::types as tx;

declare_id!("5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY");

#[program]
pub mod arbiter {
    use super::*;

    /// Permissionlessly create a binary over/under market on a World Cup stat.
    pub fn create_market(ctx: Context<CreateMarket>, args: CreateMarketArgs) -> Result<()> {
        instructions::create_market::create_market(ctx, args)
    }

    /// Buy YES/NO shares from the constant-product AMM.
    pub fn buy(ctx: Context<Trade>, side: Side, amount_in: u64, min_shares_out: u128) -> Result<()> {
        instructions::trade::buy(ctx, side, amount_in, min_shares_out)
    }

    /// Sell YES/NO shares back to the AMM.
    pub fn sell(ctx: Context<Trade>, side: Side, shares_in: u128, min_amount_out: u64) -> Result<()> {
        instructions::trade::sell(ctx, side, shares_in, min_amount_out)
    }

    /// Trustlessly resolve the market by CPI-verifying a TxLINE Merkle proof.
    #[allow(clippy::too_many_arguments)]
    pub fn settle(
        ctx: Context<Settle>,
        claimed_outcome: Side,
        ts: i64,
        fixture_summary: tx::ScoresBatchSummary,
        fixture_proof: Vec<tx::ProofNode>,
        main_tree_proof: Vec<tx::ProofNode>,
        stat_a: tx::StatTerm,
        stat_b: Option<tx::StatTerm>,
        op: Option<tx::BinaryExpression>,
    ) -> Result<()> {
        instructions::settle::settle(
            ctx,
            claimed_outcome,
            ts,
            fixture_summary,
            fixture_proof,
            main_tree_proof,
            stat_a,
            stat_b,
            op,
        )
    }

    /// Redeem winning shares pro-rata from the vault.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        instructions::claim::claim(ctx)
    }

    /// Creator recovers seed liquidity if the winning side has no holders.
    pub fn reclaim(ctx: Context<Reclaim>) -> Result<()> {
        instructions::claim::reclaim(ctx)
    }
}
