/// PDA seeds and protocol limits.
pub const MARKET_SEED: &[u8] = b"market";
pub const VAULT_SEED: &[u8] = b"vault";
pub const POSITION_SEED: &[u8] = b"position";

/// Maximum market fee (5%).
pub const MAX_FEE_BPS: u16 = 500;

/// Bounds for a creator-chosen opening YES probability (basis points). `0` is a
/// sentinel for the 50/50 default; any explicit value must sit inside this band
/// so neither outcome reserve collapses to zero.
pub const MIN_OPENING_BPS: u16 = 100;
pub const MAX_OPENING_BPS: u16 = 9900;

use anchor_lang::prelude::Pubkey;
use anchor_lang::pubkey;

/// Canonical TxLINE `txoracle` deployments. A market's oracle must be one of
/// these — settlement CPIs only into the genuine verifier.
pub const TXORACLE_DEVNET: Pubkey = pubkey!("6pW64gN1s2uqjHkn1unFeEjAwJkPGHoppGvS715wyP2J");
pub const TXORACLE_MAINNET: Pubkey = pubkey!("9ExbZjAapQww1vfcisDmrngPinHTEfpjYRWMunJgcKaA");

pub fn is_known_oracle(program_id: &Pubkey) -> bool {
    *program_id == TXORACLE_DEVNET || *program_id == TXORACLE_MAINNET
}
