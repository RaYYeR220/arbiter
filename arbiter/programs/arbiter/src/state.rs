use anchor_lang::prelude::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum Side {
    Yes,
    No,
}

impl Side {
    pub fn other(self) -> Side {
        match self {
            Side::Yes => Side::No,
            Side::No => Side::Yes,
        }
    }
}

/// Over/under comparison. `EqualTo` is intentionally excluded: a binary market
/// needs a clean integer complement, which only `>`/`<` provide.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum Comparison {
    GreaterThan,
    LessThan,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum MarketStatus {
    Open,
    Resolved,
}

/// How a combined (two-stat) market folds its two proven terms before the
/// comparison/threshold is applied. Mirrors `txoracle::BinaryExpression`.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum CombineOp {
    Add,
    Subtract,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub creator: Pubkey,
    pub market_id: u64,
    pub collateral_mint: Pubkey,
    pub vault: Pubkey,
    /// The txoracle program this market trusts for settlement. Pinned at
    /// creation to a known TxLINE deployment so no one can settle through a
    /// counterfeit verifier.
    pub oracle_program: Pubkey,
    /// TxLINE fixture id this market settles against.
    pub fixture_id: i64,
    /// Encoded TxLINE stat key (e.g. soccer P1 goals at full time).
    pub stat_key: u32,
    /// Stat period dimension carried in the proof's ScoreStat.
    pub stat_period: i32,
    /// Optional second TxLINE stat key for a combined (total) market. `Some`
    /// iff `combine` is `Some`.
    pub stat_key2: Option<u32>,
    /// Period for the second stat. Meaningful only when `stat_key2` is `Some`.
    pub stat_period2: i32,
    /// How the two proven stats are folded before comparison. `Some` iff
    /// `stat_key2` is `Some`; `None` for a single-stat market.
    pub combine: Option<CombineOp>,
    pub comparison: Comparison,
    pub threshold: i32,
    /// Unix seconds; trading closes and settlement opens at this time.
    pub resolve_time: i64,
    pub fee_bps: u16,
    pub reserve_yes: u128,
    pub reserve_no: u128,
    pub supply_yes: u128,
    pub supply_no: u128,
    /// Collateral (USDC base units) currently held in the vault.
    pub collateral: u64,
    pub status: MarketStatus,
    pub outcome: Option<Side>,
    pub bump: u8,
    pub vault_bump: u8,
}

impl Market {
    pub fn reserves(&self, side: Side) -> (u128, u128) {
        match side {
            Side::Yes => (self.reserve_yes, self.reserve_no),
            Side::No => (self.reserve_no, self.reserve_yes),
        }
    }

    pub fn set_reserves(&mut self, side: Side, buy_reserve: u128, other_reserve: u128) {
        match side {
            Side::Yes => {
                self.reserve_yes = buy_reserve;
                self.reserve_no = other_reserve;
            }
            Side::No => {
                self.reserve_no = buy_reserve;
                self.reserve_yes = other_reserve;
            }
        }
    }

    pub fn supply(&self, side: Side) -> u128 {
        match side {
            Side::Yes => self.supply_yes,
            Side::No => self.supply_no,
        }
    }

    pub fn add_supply(&mut self, side: Side, delta: u128) -> Option<()> {
        match side {
            Side::Yes => self.supply_yes = self.supply_yes.checked_add(delta)?,
            Side::No => self.supply_no = self.supply_no.checked_add(delta)?,
        }
        Some(())
    }

    pub fn sub_supply(&mut self, side: Side, delta: u128) -> Option<()> {
        match side {
            Side::Yes => self.supply_yes = self.supply_yes.checked_sub(delta)?,
            Side::No => self.supply_no = self.supply_no.checked_sub(delta)?,
        }
        Some(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub yes_shares: u128,
    pub no_shares: u128,
    pub bump: u8,
}

impl Position {
    pub fn shares(&self, side: Side) -> u128 {
        match side {
            Side::Yes => self.yes_shares,
            Side::No => self.no_shares,
        }
    }

    pub fn add_shares(&mut self, side: Side, delta: u128) -> Option<()> {
        match side {
            Side::Yes => self.yes_shares = self.yes_shares.checked_add(delta)?,
            Side::No => self.no_shares = self.no_shares.checked_add(delta)?,
        }
        Some(())
    }

    pub fn sub_shares(&mut self, side: Side, delta: u128) -> Option<()> {
        match side {
            Side::Yes => self.yes_shares = self.yes_shares.checked_sub(delta)?,
            Side::No => self.no_shares = self.no_shares.checked_sub(delta)?,
        }
        Some(())
    }
}
