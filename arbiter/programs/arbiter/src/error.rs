use anchor_lang::prelude::*;

#[error_code]
pub enum ArbiterError {
    #[msg("Resolve time must be in the future")]
    ResolveTimeInPast,
    #[msg("Funding amount must be greater than zero")]
    ZeroFunding,
    #[msg("Fee exceeds the maximum allowed")]
    FeeTooHigh,
    #[msg("Market is not open for trading")]
    MarketNotOpen,
    #[msg("Trading window has closed (past resolve time)")]
    TradingClosed,
    #[msg("Market is not yet resolvable")]
    NotYetResolvable,
    #[msg("Market is already resolved")]
    AlreadyResolved,
    #[msg("Market is not resolved yet")]
    NotResolved,
    #[msg("AMM math failed (overflow or invalid state)")]
    MathError,
    #[msg("Slippage: output below minimum")]
    SlippageExceeded,
    #[msg("Insufficient shares in position")]
    InsufficientShares,
    #[msg("Proof fixture does not match the market")]
    FixtureMismatch,
    #[msg("Proof stat key/period does not match the market")]
    StatMismatch,
    #[msg("Proof timestamp precedes the resolve time")]
    ProofBeforeResolve,
    #[msg("Nothing to claim on the winning side")]
    NothingToClaim,
    #[msg("Only the creator may reclaim seed liquidity")]
    NotCreator,
    #[msg("Winning side has holders; reclaim is unavailable")]
    HasWinners,
    #[msg("Oracle program is not a known TxLINE deployment")]
    UnknownOracle,
    #[msg("Oracle program does not match the market's pinned oracle")]
    OracleMismatch,
    #[msg("Opening odds out of range or produce a zero reserve")]
    BadOpeningOdds,
    #[msg("Combined market needs both a second stat and a combine op")]
    BadCombine,
    #[msg("Oracle did not return TRUE for the claimed outcome's predicate")]
    PredicateFailed,
}
