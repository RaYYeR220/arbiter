use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::constants::*;
use crate::error::ArbiterError;
use crate::state::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct CreateMarketArgs {
    pub market_id: u64,
    pub oracle_program: Pubkey,
    pub fixture_id: i64,
    pub stat_key: u32,
    pub stat_period: i32,
    /// Optional second stat for a combined (total) market.
    pub stat_key2: Option<u32>,
    pub stat_period2: i32,
    /// `Some` iff `stat_key2` is `Some` — how the two stats are folded.
    pub combine: Option<CombineOp>,
    pub comparison: Comparison,
    pub threshold: i32,
    pub resolve_time: i64,
    pub fee_bps: u16,
    pub funding: u64,
    /// Opening YES probability in basis points. `0` defaults to 5000 (50/50);
    /// any explicit value must sit in [MIN_OPENING_BPS, MAX_OPENING_BPS].
    pub opening_yes_bps: u16,
}

#[derive(Accounts)]
#[instruction(args: CreateMarketArgs)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(
        init,
        payer = creator,
        space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, creator.key().as_ref(), &args.market_id.to_le_bytes()],
        bump
    )]
    pub market: Account<'info, Market>,

    #[account(
        init,
        payer = creator,
        seeds = [VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = collateral_mint,
        token::authority = market,
    )]
    pub vault: Account<'info, TokenAccount>,

    pub collateral_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = creator_token_account.mint == collateral_mint.key(),
        constraint = creator_token_account.owner == creator.key(),
    )]
    pub creator_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn create_market(ctx: Context<CreateMarket>, args: CreateMarketArgs) -> Result<()> {
    require!(args.funding > 0, ArbiterError::ZeroFunding);
    require!(args.fee_bps <= MAX_FEE_BPS, ArbiterError::FeeTooHigh);
    require!(is_known_oracle(&args.oracle_program), ArbiterError::UnknownOracle);
    // Sanity only: a market may be created on an already-finished fixture so it
    // can be settled with historical proofs. The real finality gates live in
    // `settle` (`now >= resolve_time` AND `ts >= resolve_time`).
    require!(args.resolve_time > 0, ArbiterError::ResolveTimeInPast);

    // A combined (total) market needs both a second stat and a combine op; a
    // single-stat market needs neither.
    require!(
        args.stat_key2.is_some() == args.combine.is_some(),
        ArbiterError::BadCombine
    );

    // Opening YES probability (bps). 0 -> default 50/50; otherwise bounded.
    if args.opening_yes_bps != 0 {
        require!(
            (MIN_OPENING_BPS..=MAX_OPENING_BPS).contains(&args.opening_yes_bps),
            ArbiterError::BadOpeningOdds
        );
    }
    // Constant-sum seeding so the opening price equals p exactly (no sqrt):
    //   price_yes = reserve_no / (reserve_yes + reserve_no) = p.
    let p = if args.opening_yes_bps == 0 {
        5000u128
    } else {
        args.opening_yes_bps as u128
    };
    let two_f = (args.funding as u128) * 2;
    let reserve_no = two_f * p / 10_000; // = 2F*p
    let reserve_yes = two_f - reserve_no; // = 2F*(1-p)
    require!(
        reserve_yes > 0 && reserve_no > 0,
        ArbiterError::BadOpeningOdds
    );

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.creator_token_account.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.creator.to_account_info(),
            },
        ),
        args.funding,
    )?;

    let m = &mut ctx.accounts.market;
    m.creator = ctx.accounts.creator.key();
    m.market_id = args.market_id;
    m.collateral_mint = ctx.accounts.collateral_mint.key();
    m.vault = ctx.accounts.vault.key();
    m.oracle_program = args.oracle_program;
    m.fixture_id = args.fixture_id;
    m.stat_key = args.stat_key;
    m.stat_period = args.stat_period;
    m.stat_key2 = args.stat_key2;
    m.stat_period2 = args.stat_period2;
    m.combine = args.combine;
    m.comparison = args.comparison;
    m.threshold = args.threshold;
    m.resolve_time = args.resolve_time;
    m.fee_bps = args.fee_bps;
    m.reserve_yes = reserve_yes;
    m.reserve_no = reserve_no;
    m.supply_yes = 0;
    m.supply_no = 0;
    m.collateral = args.funding;
    m.status = MarketStatus::Open;
    m.outcome = None;
    m.bump = ctx.bumps.market;
    m.vault_bump = ctx.bumps.vault;

    emit!(MarketCreated {
        market: m.key(),
        creator: m.creator,
        fixture_id: m.fixture_id,
        stat_key: m.stat_key,
        comparison: m.comparison,
        threshold: m.threshold,
        resolve_time: m.resolve_time,
        funding: args.funding,
    });
    Ok(())
}

#[event]
pub struct MarketCreated {
    pub market: Pubkey,
    pub creator: Pubkey,
    pub fixture_id: i64,
    pub stat_key: u32,
    pub comparison: Comparison,
    pub threshold: i32,
    pub resolve_time: i64,
    pub funding: u64,
}
