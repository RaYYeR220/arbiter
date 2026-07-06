//! TEST-ONLY mock of TxLINE `txoracle::validate_stat`.
//!
//! The real verifier returns the predicate result as a Borsh bool via
//! `set_return_data` and does NOT revert on a false predicate. To unit-test that
//! Arbiter's `settle` *enforces* that return value (rather than trusting the CPI
//! to succeed), we need a program at the pinned oracle address whose boolean
//! return we can drive deterministically.
//!
//! This program ignores the Merkle proof entirely and derives its answer from the
//! CPI's `ts` argument (the 8 bytes right after Arbiter's 8-byte instruction
//! discriminator), so a test can request each branch:
//!   ts == 1  -> return `[1]` (true)      -> settle should succeed
//!   ts == 2  -> return `[0]` (false)     -> settle should reject (PredicateFailed)
//!   other    -> set no return data       -> settle should reject (PredicateFailed)
//!
//! It is never deployed to any real cluster.
use anchor_lang::solana_program::{
    account_info::AccountInfo, entrypoint, entrypoint::ProgramResult, program::set_return_data,
    pubkey::Pubkey,
};

entrypoint!(process_instruction);

pub fn process_instruction(
    _program_id: &Pubkey,
    _accounts: &[AccountInfo],
    data: &[u8],
) -> ProgramResult {
    if data.len() >= 16 {
        let ts = i64::from_le_bytes(data[8..16].try_into().unwrap());
        match ts {
            1 => set_return_data(&[1]), // predicate holds
            2 => set_return_data(&[0]), // predicate fails (no revert, just false)
            _ => {}                     // oracle returned nothing
        }
    }
    Ok(())
}
