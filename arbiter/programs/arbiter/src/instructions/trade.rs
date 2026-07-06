use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::error::ArbiterError;
use crate::fpmm;
use crate::state::*;

#[derive(Accounts)]
pub struct Trade<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,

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
        constraint = trader_token_account.mint == market.collateral_mint,
        constraint = trader_token_account.owner == trader.key(),
    )]
    pub trader_token_account: Account<'info, TokenAccount>,

    #[account(
        init_if_needed,
        payer = trader,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), trader.key().as_ref()],
        bump
    )]
    pub position: Account<'info, Position>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

impl<'info> Trade<'info> {
    fn require_open(&self) -> Result<()> {
        require!(self.market.status == MarketStatus::Open, ArbiterError::MarketNotOpen);
        let now = Clock::get()?.unix_timestamp;
        require!(now < self.market.resolve_time, ArbiterError::TradingClosed);
        Ok(())
    }

    fn market_signer_seeds(&self) -> [Vec<u8>; 4] {
        [
            MARKET_SEED.to_vec(),
            self.market.creator.as_ref().to_vec(),
            self.market.market_id.to_le_bytes().to_vec(),
            vec![self.market.bump],
        ]
    }
}

pub fn buy(ctx: Context<Trade>, side: Side, amount_in: u64, min_shares_out: u128) -> Result<()> {
    ctx.accounts.require_open()?;
    require!(amount_in > 0, ArbiterError::ZeroFunding);

    let (buy_reserve, other_reserve) = ctx.accounts.market.reserves(side);
    let res = fpmm::buy(amount_in as u128, buy_reserve, other_reserve, ctx.accounts.market.fee_bps)
        .ok_or(ArbiterError::MathError)?;
    require!(res.shares_out >= min_shares_out, ArbiterError::SlippageExceeded);

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.trader_token_account.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.trader.to_account_info(),
            },
        ),
        amount_in,
    )?;

    let trader_key = ctx.accounts.trader.key();
    let market_key = ctx.accounts.market.key();
    let position_bump = ctx.bumps.position;

    let market = &mut ctx.accounts.market;
    market.set_reserves(side, res.new_buy_reserve, res.new_other_reserve);
    market.add_supply(side, res.shares_out).ok_or(ArbiterError::MathError)?;
    market.collateral = market.collateral.checked_add(amount_in).ok_or(ArbiterError::MathError)?;

    let position = &mut ctx.accounts.position;
    position.market = market_key;
    position.owner = trader_key;
    position.bump = position_bump;
    position.add_shares(side, res.shares_out).ok_or(ArbiterError::MathError)?;

    emit!(Traded {
        market: market_key,
        trader: trader_key,
        side,
        is_buy: true,
        shares: res.shares_out,
        amount: amount_in,
    });
    Ok(())
}

pub fn sell(ctx: Context<Trade>, side: Side, shares_in: u128, min_amount_out: u64) -> Result<()> {
    ctx.accounts.require_open()?;
    require!(shares_in > 0, ArbiterError::InsufficientShares);
    require!(
        ctx.accounts.position.shares(side) >= shares_in,
        ArbiterError::InsufficientShares
    );

    let (buy_reserve, other_reserve) = ctx.accounts.market.reserves(side);
    let res = fpmm::sell(shares_in, buy_reserve, other_reserve, ctx.accounts.market.fee_bps)
        .ok_or(ArbiterError::MathError)?;
    let amount_out = u64::try_from(res.amount_out).map_err(|_| ArbiterError::MathError)?;
    require!(amount_out >= min_amount_out, ArbiterError::SlippageExceeded);
    require!(ctx.accounts.market.collateral >= amount_out, ArbiterError::MathError);

    let seeds = ctx.accounts.market_signer_seeds();
    let signer: &[&[&[u8]]] = &[&[&seeds[0], &seeds[1], &seeds[2], &seeds[3]]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.trader_token_account.to_account_info(),
                authority: ctx.accounts.market.to_account_info(),
            },
            signer,
        ),
        amount_out,
    )?;

    let trader_key = ctx.accounts.trader.key();
    let market_key = ctx.accounts.market.key();

    let market = &mut ctx.accounts.market;
    market.set_reserves(side, res.new_buy_reserve, res.new_other_reserve);
    market.sub_supply(side, shares_in).ok_or(ArbiterError::MathError)?;
    market.collateral = market.collateral.checked_sub(amount_out).ok_or(ArbiterError::MathError)?;

    let position = &mut ctx.accounts.position;
    position.sub_shares(side, shares_in).ok_or(ArbiterError::MathError)?;

    emit!(Traded {
        market: market_key,
        trader: trader_key,
        side,
        is_buy: false,
        shares: shares_in,
        amount: amount_out,
    });
    Ok(())
}

#[event]
pub struct Traded {
    pub market: Pubkey,
    pub trader: Pubkey,
    pub side: Side,
    pub is_buy: bool,
    pub shares: u128,
    pub amount: u64,
}
