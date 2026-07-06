//! End-to-end lifecycle tests on LiteSVM (in-process SVM — Windows-friendly,
//! no validator, no faucet). Covers create_market → buy → sell and slippage,
//! plus `settle`'s predicate enforcement via a mock oracle (see the settle
//! section at the bottom). The full Merkle-proof settle path is additionally
//! exercised on devnet against the real txoracle (`sdk/scripts/*`).

use anchor_lang::{AccountDeserialize, InstructionData};
use anchor_lang::solana_program::{
    clock::Clock,
    instruction::{AccountMeta, Instruction},
    system_program,
};
use arbiter::constants::{MARKET_SEED, POSITION_SEED, TXORACLE_DEVNET, VAULT_SEED};
use arbiter::instructions::create_market::CreateMarketArgs;
use arbiter::state::{CombineOp, Comparison, Market, MarketStatus, Position, Side};

use litesvm::LiteSVM;
use litesvm_token::{spl_token, CreateAssociatedTokenAccount, CreateMint, MintTo};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_pubkey::Pubkey;
use solana_signer::Signer;
use solana_transaction::Transaction;

const PROGRAM_ID: Pubkey = arbiter::ID;
const USDC: u64 = 1_000_000; // 1 USDC (6 dp)
const NOW: i64 = 1_000_000;
const RESOLVE_TIME: i64 = 2_000_000_000;

struct Env {
    svm: LiteSVM,
    creator: Keypair,
    mint: Pubkey,
    creator_ata: Pubkey,
}

fn setup() -> Env {
    let mut svm = LiteSVM::new();
    let so = include_bytes!("../../../target/deploy/arbiter.so");
    svm.add_program(PROGRAM_ID, so).unwrap();

    // deterministic clock so resolve-time checks are stable
    let mut clock: Clock = Clock::default();
    clock.unix_timestamp = NOW;
    svm.set_sysvar(&clock);

    let creator = Keypair::new();
    svm.airdrop(&creator.pubkey(), 100 * 1_000_000_000).unwrap();

    let mint = CreateMint::new(&mut svm, &creator)
        .authority(&creator.pubkey())
        .decimals(6)
        .send()
        .unwrap();
    let creator_ata = CreateAssociatedTokenAccount::new(&mut svm, &creator, &mint)
        .owner(&creator.pubkey())
        .send()
        .unwrap();
    MintTo::new(&mut svm, &creator, &mint, &creator_ata, 1_000_000 * USDC)
        .send()
        .unwrap();

    Env { svm, creator, mint, creator_ata }
}

fn market_pda(creator: &Pubkey, market_id: u64) -> Pubkey {
    Pubkey::find_program_address(
        &[MARKET_SEED, creator.as_ref(), &market_id.to_le_bytes()],
        &PROGRAM_ID,
    )
    .0
}

fn vault_pda(market: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[VAULT_SEED, market.as_ref()], &PROGRAM_ID).0
}

fn position_pda(market: &Pubkey, owner: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[POSITION_SEED, market.as_ref(), owner.as_ref()], &PROGRAM_ID).0
}

fn send(env: &mut Env, ix: Instruction, signers: &[&Keypair]) -> Result<(), String> {
    let msg = Message::new(&[ix], Some(&signers[0].pubkey()));
    let tx = Transaction::new(signers, msg, env.svm.latest_blockhash());
    env.svm
        .send_transaction(tx)
        .map(|_| ())
        .map_err(|e| format!("{:?}", e.err))
}

fn market(env: &Env, market: &Pubkey) -> Market {
    let acc = env.svm.get_account(market).unwrap();
    Market::try_deserialize(&mut &acc.data[..]).unwrap()
}

fn token_balance(env: &Env, ata: &Pubkey) -> u64 {
    litesvm_token::get_spl_account::<spl_token::state::Account>(&env.svm, ata)
        .unwrap()
        .amount
}

/// Full-control create helper. Returns `Result` so negative paths (bad opening
/// odds, inconsistent combine, etc.) can be asserted; positive callers `.expect`.
#[allow(clippy::too_many_arguments)]
fn create_market_full(
    env: &mut Env,
    market_id: u64,
    funding: u64,
    stat_key2: Option<u32>,
    stat_period2: i32,
    combine: Option<CombineOp>,
    resolve_time: i64,
    opening_yes_bps: u16,
) -> Result<Pubkey, String> {
    let creator = env.creator.pubkey();
    let m = market_pda(&creator, market_id);
    let args = CreateMarketArgs {
        market_id,
        oracle_program: TXORACLE_DEVNET,
        fixture_id: 17_271_370,
        stat_key: 1, // P1 total goals
        stat_period: 0,
        stat_key2,
        stat_period2,
        combine,
        comparison: Comparison::GreaterThan,
        threshold: 1, // "P1 scores > 1 goal"
        resolve_time,
        fee_bps: 100, // 1%
        funding,
        opening_yes_bps,
    };
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(creator, true),
            AccountMeta::new(m, false),
            AccountMeta::new(vault_pda(&m), false),
            AccountMeta::new_readonly(env.mint, false),
            AccountMeta::new(env.creator_ata, false),
            AccountMeta::new_readonly(spl_token::ID, false),
            AccountMeta::new_readonly(system_program::ID, false),
        ],
        data: arbiter::instruction::CreateMarket { args }.data(),
    };
    let creator_kp = env.creator.insecure_clone();
    send(env, ix, &[&creator_kp]).map(|_| m)
}

/// Default single-stat, 50/50, future-resolve market. Expects success.
fn create_market(env: &mut Env, market_id: u64, funding: u64) -> Pubkey {
    create_market_full(env, market_id, funding, None, 0, None, RESOLVE_TIME, 0)
        .expect("create_market")
}

fn buy(env: &mut Env, m: &Pubkey, trader: &Keypair, ta: &Pubkey, side: Side, amount_in: u64, min_out: u128) -> Result<(), String> {
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(trader.pubkey(), true),
            AccountMeta::new(*m, false),
            AccountMeta::new(vault_pda(m), false),
            AccountMeta::new(*ta, false),
            AccountMeta::new(position_pda(m, &trader.pubkey()), false),
            AccountMeta::new_readonly(spl_token::ID, false),
            AccountMeta::new_readonly(system_program::ID, false),
        ],
        data: arbiter::instruction::Buy { side, amount_in, min_shares_out: min_out }.data(),
    };
    let kp = trader.insecure_clone();
    send(env, ix, &[&kp])
}

fn sell(env: &mut Env, m: &Pubkey, trader: &Keypair, ta: &Pubkey, side: Side, shares_in: u128, min_out: u64) -> Result<(), String> {
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(trader.pubkey(), true),
            AccountMeta::new(*m, false),
            AccountMeta::new(vault_pda(m), false),
            AccountMeta::new(*ta, false),
            AccountMeta::new(position_pda(m, &trader.pubkey()), false),
            AccountMeta::new_readonly(spl_token::ID, false),
            AccountMeta::new_readonly(system_program::ID, false),
        ],
        data: arbiter::instruction::Sell { side, shares_in, min_amount_out: min_out }.data(),
    };
    let kp = trader.insecure_clone();
    send(env, ix, &[&kp])
}

#[test]
fn create_market_funds_vault_and_seeds_reserves() {
    let mut env = setup();
    let m = create_market(&mut env, 1, 1000 * USDC);
    let mk = market(&env, &m);
    assert_eq!(mk.status, MarketStatus::Open);
    assert_eq!(mk.collateral, 1000 * USDC);
    assert_eq!(mk.reserve_yes, (1000 * USDC) as u128);
    assert_eq!(mk.reserve_no, (1000 * USDC) as u128);
    assert_eq!(mk.fixture_id, 17_271_370);
    assert_eq!(token_balance(&env, &vault_pda(&m)), 1000 * USDC);
}

#[test]
fn buy_yes_mints_shares_and_moves_price() {
    let mut env = setup();
    let m = create_market(&mut env, 2, 1000 * USDC);
    let ta = env.creator_ata;
    let creator = env.creator.insecure_clone();

    buy(&mut env, &m, &creator, &ta, Side::Yes, 100 * USDC, 0).expect("buy");
    let mk = market(&env, &m);
    // shares minted exceed stake (price < 1)
    assert!(mk.supply_yes > (100 * USDC) as u128, "supply {}", mk.supply_yes);
    // YES reserve shrank, NO reserve grew -> YES price rose
    assert!(mk.reserve_yes < (1000 * USDC) as u128);
    assert!(mk.reserve_no > (1000 * USDC) as u128);
    assert_eq!(mk.collateral, 1100 * USDC);

    let pos = Position::try_deserialize(
        &mut &env.svm.get_account(&position_pda(&m, &creator.pubkey())).unwrap().data[..],
    )
    .unwrap();
    assert_eq!(pos.yes_shares, mk.supply_yes);
}

#[test]
fn buy_then_sell_roundtrip_returns_most_of_stake() {
    let mut env = setup();
    let m = create_market(&mut env, 3, 1000 * USDC);
    let ta = env.creator_ata;
    let creator = env.creator.insecure_clone();

    let before = token_balance(&env, &ta);
    buy(&mut env, &m, &creator, &ta, Side::Yes, 50 * USDC, 0).expect("buy");
    let pos = Position::try_deserialize(
        &mut &env.svm.get_account(&position_pda(&m, &creator.pubkey())).unwrap().data[..],
    )
    .unwrap();
    sell(&mut env, &m, &creator, &ta, Side::Yes, pos.yes_shares, 0).expect("sell");
    let after = token_balance(&env, &ta);
    // round-trip cannot be profitable (fees + rounding favour the pool)
    assert!(after <= before, "roundtrip profit: {after} > {before}");
    // but most value returns (two 1% fees + dust)
    assert!(after >= before - 2 * USDC, "excessive loss: {after} vs {before}");
}

#[test]
fn buy_with_high_min_out_fails_slippage() {
    let mut env = setup();
    let m = create_market(&mut env, 4, 1000 * USDC);
    let ta = env.creator_ata;
    let creator = env.creator.insecure_clone();
    // demand an impossible number of shares
    let err = buy(&mut env, &m, &creator, &ta, Side::Yes, 100 * USDC, u128::MAX).unwrap_err();
    // SlippageExceeded == ArbiterError code 6009
    assert!(err.contains("6009"), "expected SlippageExceeded (6009), got: {err}");
}

// --- program v2: opening odds ---------------------------------------------

#[test]
fn opening_odds_seed_price_and_keep_invariants() {
    let mut env = setup();
    let funding = 1000 * USDC;
    // YES opening probability 0.70.
    let m = create_market_full(&mut env, 10, funding, None, 0, None, RESOLVE_TIME, 7000)
        .expect("create_market");
    let mk = market(&env, &m);

    // Constant-sum seeding: reserves sum to 2F and YES price == p exactly.
    assert_eq!(mk.reserve_yes + mk.reserve_no, 2 * funding as u128);
    let p = arbiter::fpmm::price_micro(mk.reserve_yes, mk.reserve_no).unwrap();
    assert!(
        (p as i128 - 700_000).abs() <= 1,
        "opening YES price {p} should be ~700000"
    );

    // A couple of buys: product must not decrease and the market stays solvent
    // (collateral covers the larger outstanding side).
    let ta = env.creator_ata;
    let creator = env.creator.insecure_clone();
    for (side, amt) in [(Side::Yes, 50 * USDC), (Side::No, 30 * USDC)] {
        let before = market(&env, &m);
        let k0 = before.reserve_yes * before.reserve_no;
        buy(&mut env, &m, &creator, &ta, side, amt, 0).expect("buy");
        let after = market(&env, &m);
        let k1 = after.reserve_yes * after.reserve_no;
        assert!(k1 >= k0, "product decreased on trade: {k1} < {k0}");
        let max_supply = after.supply_yes.max(after.supply_no);
        assert!(
            after.collateral as u128 >= max_supply,
            "insolvent: collateral {} < max supply {}",
            after.collateral,
            max_supply
        );
    }
}

#[test]
fn opening_odds_out_of_range_rejected() {
    let mut env = setup();
    // Below MIN_OPENING_BPS (100).
    let err = create_market_full(&mut env, 15, 1000 * USDC, None, 0, None, RESOLVE_TIME, 50)
        .unwrap_err();
    // BadOpeningOdds == ArbiterError code 6019.
    assert!(err.contains("6019"), "expected BadOpeningOdds (6019), got: {err}");
    // Above MAX_OPENING_BPS (9900).
    let err = create_market_full(&mut env, 16, 1000 * USDC, None, 0, None, RESOLVE_TIME, 9950)
        .unwrap_err();
    assert!(err.contains("6019"), "expected BadOpeningOdds (6019), got: {err}");
}

// --- program v2: combined (two-stat) markets ------------------------------

#[test]
fn combined_market_stores_second_stat() {
    let mut env = setup();
    let m = create_market_full(
        &mut env,
        11,
        1000 * USDC,
        Some(2),
        0,
        Some(CombineOp::Add),
        RESOLVE_TIME,
        0,
    )
    .expect("create_market");
    let mk = market(&env, &m);
    assert_eq!(mk.stat_key, 1);
    assert_eq!(mk.stat_key2, Some(2));
    assert_eq!(mk.stat_period2, 0);
    assert_eq!(mk.combine, Some(CombineOp::Add));

    // A plain single-stat market still stores None for both.
    let m2 = create_market(&mut env, 12, 1000 * USDC);
    let mk2 = market(&env, &m2);
    assert_eq!(mk2.stat_key2, None);
    assert_eq!(mk2.combine, None);
}

#[test]
fn inconsistent_combine_rejected() {
    let mut env = setup();
    // stat_key2 set but no combine op -> BadCombine (6020).
    let err = create_market_full(&mut env, 17, 1000 * USDC, Some(2), 0, None, RESOLVE_TIME, 0)
        .unwrap_err();
    assert!(err.contains("6020"), "expected BadCombine (6020), got: {err}");
    // combine op set but no stat_key2 -> BadCombine (6020).
    let err = create_market_full(
        &mut env,
        18,
        1000 * USDC,
        None,
        0,
        Some(CombineOp::Add),
        RESOLVE_TIME,
        0,
    )
    .unwrap_err();
    assert!(err.contains("6020"), "expected BadCombine (6020), got: {err}");
}

// --- program v2: relaxed create-time resolve gate -------------------------

#[test]
fn create_market_with_past_resolve_time_succeeds() {
    let mut env = setup();
    // resolve_time strictly before the clock NOW; this used to fail.
    let past = NOW - 500_000;
    let m = create_market_full(&mut env, 13, 1000 * USDC, None, 0, None, past, 0)
        .expect("create_market should succeed with a past resolve_time");
    let mk = market(&env, &m);
    assert_eq!(mk.resolve_time, past);
    assert_eq!(mk.status, MarketStatus::Open);
}

// --- settle: the oracle's predicate result is ENFORCED ---------------------
//
// The real `validate_stat` returns a bool and does NOT revert on a false
// predicate, so `settle` must read that CPI return and require `true`. We put a
// mock oracle at the pinned address whose boolean return we drive via the CPI
// `ts` field (1 -> true, 2 -> false, other -> no return data). A market created
// with resolve_time = 1 makes any ts >= 1 pass the finality gate, isolating the
// return-value check.

const MOCK_ORACLE_SO: &[u8] = include_bytes!("../../../target/deploy/mock_oracle.so");

fn add_mock_oracle(env: &mut Env) {
    env.svm.add_program(TXORACLE_DEVNET, MOCK_ORACLE_SO).unwrap();
}

/// A single-stat market whose stat/period match the proof the settle helper
/// builds (key 1, period 0), with a past resolve_time so settle is open.
fn settle_market(env: &mut Env, market_id: u64) -> Pubkey {
    create_market_full(env, market_id, 1000 * USDC, None, 0, None, 1, 0).expect("create_market")
}

fn settle(env: &mut Env, m: &Pubkey, ts: i64) -> Result<(), String> {
    use arbiter::txoracle::types as tx;
    let stat_a = tx::StatTerm {
        stat_to_prove: tx::ScoreStat { key: 1, value: 2, period: 0 },
        event_stat_root: [0u8; 32],
        stat_proof: vec![],
    };
    let fixture_summary = tx::ScoresBatchSummary {
        fixture_id: 17_271_370,
        update_stats: tx::ScoresUpdateStats { update_count: 0, min_timestamp: 0, max_timestamp: 0 },
        events_sub_tree_root: [0u8; 32],
    };
    let data = arbiter::instruction::Settle {
        claimed_outcome: Side::Yes,
        ts,
        fixture_summary,
        fixture_proof: vec![],
        main_tree_proof: vec![],
        stat_a,
        stat_b: None,
        op: None,
    }
    .data();
    let settler = env.creator.pubkey();
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(settler, true),
            AccountMeta::new(*m, false),
            AccountMeta::new_readonly(Pubkey::new_unique(), false), // daily_scores_merkle_roots (mock ignores)
            AccountMeta::new_readonly(TXORACLE_DEVNET, false),      // oracle_program (the mock)
        ],
        data,
    };
    let kp = env.creator.insecure_clone();
    send(env, ix, &[&kp])
}

#[test]
fn settle_resolves_when_oracle_returns_true() {
    let mut env = setup();
    add_mock_oracle(&mut env);
    let m = settle_market(&mut env, 20);
    settle(&mut env, &m, 1).expect("settle should succeed when the oracle returns true");
    let mk = market(&env, &m);
    assert_eq!(mk.status, MarketStatus::Resolved);
    assert_eq!(mk.outcome, Some(Side::Yes));
}

#[test]
fn settle_rejected_when_oracle_returns_false() {
    let mut env = setup();
    add_mock_oracle(&mut env);
    let m = settle_market(&mut env, 21);
    // The exploit: the CPI *succeeds* but returns `false`. settle must reject it.
    let err = settle(&mut env, &m, 2).unwrap_err();
    // PredicateFailed == ArbiterError code 6021.
    assert!(err.contains("6021"), "expected PredicateFailed (6021), got: {err}");
    assert_eq!(
        market(&env, &m).status,
        MarketStatus::Open,
        "a false predicate must NOT resolve the market"
    );
}

#[test]
fn settle_rejected_when_oracle_returns_nothing() {
    let mut env = setup();
    add_mock_oracle(&mut env);
    let m = settle_market(&mut env, 22);
    let err = settle(&mut env, &m, 3).unwrap_err();
    assert!(err.contains("6021"), "expected PredicateFailed (6021), got: {err}");
    assert_eq!(market(&env, &m).status, MarketStatus::Open);
}
