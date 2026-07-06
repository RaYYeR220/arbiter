use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::{get_return_data, invoke},
};

use crate::constants::*;
use crate::error::ArbiterError;
use crate::state::*;

// Types generated from the vendored txoracle IDL (see declare_program! in lib.rs).
use crate::txoracle::types as tx;

/// Anchor discriminator for `txoracle::validate_stat` (from the IDL).
const VALIDATE_STAT_DISCRIMINATOR: [u8; 8] = [107, 197, 232, 90, 191, 136, 105, 185];

fn append<T: AnchorSerialize>(data: &mut Vec<u8>, value: &T) -> Result<()> {
    value
        .serialize(data)
        .map_err(|_| error!(ArbiterError::MathError))
}

#[derive(Accounts)]
pub struct Settle<'info> {
    /// Permissionless — anyone (e.g. a keeper) may submit the resolving proof.
    pub settler: Signer<'info>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,

    /// CHECK: the txoracle `daily_scores_roots` account. Its PDA, owner and the
    /// Merkle root within are validated inside `validate_stat` via CPI.
    pub daily_scores_merkle_roots: UncheckedAccount<'info>,

    /// CHECK: must equal the market's pinned oracle program; only used as the
    /// CPI target. Pinned at market creation to a known TxLINE deployment.
    #[account(
        executable,
        constraint = oracle_program.key() == market.oracle_program @ ArbiterError::OracleMismatch
    )]
    pub oracle_program: UncheckedAccount<'info>,
}

/// Build the txoracle predicate enforced for the *claimed* side. YES uses the
/// market's predicate `P`; NO uses its integer complement `¬P`:
///   ¬(x > t) = x < t+1   ;   ¬(x < t) = x > t-1.
fn build_predicate(
    comparison: Comparison,
    threshold: i32,
    claimed: Side,
) -> Result<tx::TraderPredicate> {
    let (cmp, thr) = match (comparison, claimed) {
        (Comparison::GreaterThan, Side::Yes) => (tx::Comparison::GreaterThan, threshold),
        (Comparison::LessThan, Side::Yes) => (tx::Comparison::LessThan, threshold),
        (Comparison::GreaterThan, Side::No) => (
            tx::Comparison::LessThan,
            threshold.checked_add(1).ok_or(ArbiterError::MathError)?,
        ),
        (Comparison::LessThan, Side::No) => (
            tx::Comparison::GreaterThan,
            threshold.checked_sub(1).ok_or(ArbiterError::MathError)?,
        ),
    };
    Ok(tx::TraderPredicate {
        threshold: thr,
        comparison: cmp,
    })
}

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
    {
        let m = &ctx.accounts.market;
        require!(m.status == MarketStatus::Open, ArbiterError::AlreadyResolved);
        let now = Clock::get()?.unix_timestamp;
        require!(now >= m.resolve_time, ArbiterError::NotYetResolvable);
        // Finality gate: the proven record must be at/after the resolve time so
        // a final-phase stat (e.g. full-time goals) is its settled value.
        require!(ts >= m.resolve_time, ArbiterError::ProofBeforeResolve);
        // Bind the proof to THIS market's fixture and stat.
        require!(
            fixture_summary.fixture_id == m.fixture_id,
            ArbiterError::FixtureMismatch
        );
        require!(
            stat_a.stat_to_prove.key == m.stat_key
                && stat_a.stat_to_prove.period == m.stat_period,
            ArbiterError::StatMismatch
        );
        // Combined (total) markets: the second proven term and the combine op
        // must match what was pinned at creation. Single-stat markets must NOT
        // carry a second term or op.
        match (m.stat_key2, m.combine) {
            (Some(k2), Some(cmb)) => {
                let sb = stat_b.as_ref().ok_or(ArbiterError::StatMismatch)?;
                require!(
                    sb.stat_to_prove.key == k2 && sb.stat_to_prove.period == m.stat_period2,
                    ArbiterError::StatMismatch
                );
                let ok = matches!(
                    (op, cmb),
                    (Some(tx::BinaryExpression::Add), CombineOp::Add)
                        | (Some(tx::BinaryExpression::Subtract), CombineOp::Subtract)
                );
                require!(ok, ArbiterError::StatMismatch);
            }
            (None, None) => {
                require!(stat_b.is_none() && op.is_none(), ArbiterError::StatMismatch)
            }
            _ => return err!(ArbiterError::StatMismatch),
        }
    }

    let predicate = build_predicate(
        ctx.accounts.market.comparison,
        ctx.accounts.market.threshold,
        claimed_outcome,
    )?;

    // The trustless settlement trigger: a manual CPI into txoracle::validate_stat.
    // A forged/unanchored Merkle proof makes it REVERT (Invalid*Proof), aborting
    // this tx. A valid proof with a FALSE predicate, however, does NOT revert —
    // the oracle returns the boolean result via set_return_data. So the CPI
    // succeeding is necessary but NOT sufficient: we MUST read that return value
    // and require `true`, or a settler could resolve the market to a losing
    // outcome. We pass the oracle program account so the runtime can dispatch it.
    let mut data = Vec::with_capacity(512);
    data.extend_from_slice(&VALIDATE_STAT_DISCRIMINATOR);
    append(&mut data, &ts)?;
    append(&mut data, &fixture_summary)?;
    append(&mut data, &fixture_proof)?;
    append(&mut data, &main_tree_proof)?;
    append(&mut data, &predicate)?;
    append(&mut data, &stat_a)?;
    append(&mut data, &stat_b)?;
    append(&mut data, &op)?;

    let ix = Instruction {
        program_id: ctx.accounts.oracle_program.key(),
        accounts: vec![AccountMeta::new_readonly(
            ctx.accounts.daily_scores_merkle_roots.key(),
            false,
        )],
        data,
    };
    invoke(
        &ix,
        &[
            ctx.accounts.daily_scores_merkle_roots.to_account_info(),
            ctx.accounts.oracle_program.to_account_info(),
        ],
    )?;

    // Enforce the predicate result. `validate_stat` returns a Borsh bool (1 byte:
    // [1] = true, [0] = false) and does NOT revert when the predicate is false.
    // Require the genuine pinned oracle returned exactly `true`.
    let (ret_program, ret_data) =
        get_return_data().ok_or(ArbiterError::PredicateFailed)?;
    require_keys_eq!(
        ret_program,
        ctx.accounts.oracle_program.key(),
        ArbiterError::OracleMismatch
    );
    require!(
        matches!(ret_data.as_slice(), [1]),
        ArbiterError::PredicateFailed
    );

    let m = &mut ctx.accounts.market;
    m.outcome = Some(claimed_outcome);
    m.status = MarketStatus::Resolved;

    emit!(MarketResolved {
        market: m.key(),
        outcome: claimed_outcome,
        ts,
    });
    Ok(())
}

#[event]
pub struct MarketResolved {
    pub market: Pubkey,
    pub outcome: Side,
    pub ts: i64,
}
