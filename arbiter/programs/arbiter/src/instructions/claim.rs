use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::error::ArbiterError;
use crate::state::*;

fn market_signer_seeds(market: &Market) -> [Vec<u8>; 4] {
    [
        MARKET_SEED.to_vec(),
        market.creator.as_ref().to_vec(),
        market.market_id.to_le_bytes().to_vec(),
        vec![market.bump],
    ]
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut)]
    pub claimant: Signer<'info>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,

    #[account(mut, address = market.vault)]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), claimant.key().as_ref()],
        bump = position.bump,
        constraint = position.owner == claimant.key(),
    )]
    pub position: Account<'info, Position>,

    #[account(
        mut,
        constraint = claimant_token_account.mint == market.collateral_mint,
        constraint = claimant_token_account.owner == claimant.key(),
    )]
    pub claimant_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

/// Winning shares redeem pro-rata against the whole vault:
///   payout = collateral * user_winning_shares / remaining_winning_supply
/// `collateral` and `supply` shrink as holders claim, so the pool always
/// stays solvent and the final claimant sweeps any rounding dust.
pub fn claim(ctx: Context<Claim>) -> Result<()> {
    require!(
        ctx.accounts.market.status == MarketStatus::Resolved,
        ArbiterError::NotResolved
    );
    let outcome = ctx.accounts.market.outcome.ok_or(ArbiterError::NotResolved)?;

    let user_shares = ctx.accounts.position.shares(outcome);
    require!(user_shares > 0, ArbiterError::NothingToClaim);

    let rem_supply = ctx.accounts.market.supply(outcome);
    let collateral = ctx.accounts.market.collateral as u128;
    let payout_u128 = collateral
        .checked_mul(user_shares)
        .ok_or(ArbiterError::MathError)?
        .checked_div(rem_supply)
        .ok_or(ArbiterError::MathError)?;
    let payout = u64::try_from(payout_u128).map_err(|_| ArbiterError::MathError)?;

    let seeds = market_signer_seeds(&ctx.accounts.market);
    let signer: &[&[&[u8]]] = &[&[&seeds[0], &seeds[1], &seeds[2], &seeds[3]]];
    if payout > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.claimant_token_account.to_account_info(),
                    authority: ctx.accounts.market.to_account_info(),
                },
                signer,
            ),
            payout,
        )?;
    }

    let market_key = ctx.accounts.market.key();
    let claimant_key = ctx.accounts.claimant.key();

    let market = &mut ctx.accounts.market;
    market.collateral = market.collateral.checked_sub(payout).ok_or(ArbiterError::MathError)?;
    market.sub_supply(outcome, user_shares).ok_or(ArbiterError::MathError)?;

    let position = &mut ctx.accounts.position;
    match outcome {
        Side::Yes => position.yes_shares = 0,
        Side::No => position.no_shares = 0,
    }

    emit!(Claimed {
        market: market_key,
        claimant: claimant_key,
        outcome,
        shares: user_shares,
        payout,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct Reclaim<'info> {
    #[account(mut, address = market.creator)]
    pub creator: Signer<'info>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,

    #[account(mut, address = market.vault)]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = creator_token_account.mint == market.collateral_mint,
        constraint = creator_token_account.owner == creator.key(),
    )]
    pub creator_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

/// If the winning side ended up with no holders (e.g. only one side was ever
/// traded against the seed), the vault is unclaimable — the creator may recover
/// the remaining seed liquidity.
pub fn reclaim(ctx: Context<Reclaim>) -> Result<()> {
    require!(
        ctx.accounts.market.status == MarketStatus::Resolved,
        ArbiterError::NotResolved
    );
    let outcome = ctx.accounts.market.outcome.ok_or(ArbiterError::NotResolved)?;
    require!(ctx.accounts.market.supply(outcome) == 0, ArbiterError::HasWinners);

    let amount = ctx.accounts.market.collateral;
    require!(amount > 0, ArbiterError::NothingToClaim);

    let seeds = market_signer_seeds(&ctx.accounts.market);
    let signer: &[&[&[u8]]] = &[&[&seeds[0], &seeds[1], &seeds[2], &seeds[3]]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.creator_token_account.to_account_info(),
                authority: ctx.accounts.market.to_account_info(),
            },
            signer,
        ),
        amount,
    )?;
    ctx.accounts.market.collateral = 0;
    Ok(())
}

#[event]
pub struct Claimed {
    pub market: Pubkey,
    pub claimant: Pubkey,
    pub outcome: Side,
    pub shares: u128,
    pub payout: u64,
}
