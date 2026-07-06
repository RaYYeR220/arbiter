//! Constant-product outcome AMM (Gnosis-style FPMM) for a binary market.
//!
//! Pure integer `u128` math — no transcendentals, fully deterministic, cheap in
//! compute units, and unit-testable with golden vectors. The market keeps the
//! product of the two outcome reserves invariant across a trade:
//!
//!   buy(c):  shares_out = net + B*net/(O+net),  B' = B*O/(O+net),  O' = O+net
//!   sell(s): ret solves (B+s-ret)(O-ret) = B*O  =>  ret = smaller root of
//!            ret^2 - (B+s+O)*ret + s*O = 0
//!
//! where B = bought-side reserve, O = other-side reserve, net = amount in minus
//! fee. Fees accrue in the vault (not the reserves).

use anchor_lang::prelude::*;

pub const BPS_DENOM: u128 = 10_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BuyResult {
    pub shares_out: u128,
    pub new_buy_reserve: u128,
    pub new_other_reserve: u128,
    pub fee: u128,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SellResult {
    pub amount_out: u128,
    pub new_buy_reserve: u128,
    pub new_other_reserve: u128,
    pub fee: u128,
}

/// `floor(a * b / c)` with overflow checks.
fn mul_div(a: u128, b: u128, c: u128) -> Option<u128> {
    if c == 0 {
        return None;
    }
    a.checked_mul(b).map(|p| p / c)
}

/// Integer square root (floor) via Newton's method.
pub fn isqrt(n: u128) -> u128 {
    if n < 2 {
        return n;
    }
    let mut x = n;
    let mut y = (x + 1) / 2;
    while y < x {
        x = y;
        y = (x + n / x) / 2;
    }
    x
}

fn fee_of(amount: u128, fee_bps: u16) -> Option<u128> {
    mul_div(amount, fee_bps as u128, BPS_DENOM)
}

/// Buy `amount_in` collateral worth of the bought outcome.
///
/// `buy_reserve` / `other_reserve` are the current outcome reserves. Returns the
/// shares minted to the buyer and the post-trade reserves. The full `amount_in`
/// enters the vault; only `amount_in - fee` participates in pricing.
pub fn buy(
    amount_in: u128,
    buy_reserve: u128,
    other_reserve: u128,
    fee_bps: u16,
) -> Option<BuyResult> {
    if amount_in == 0 || buy_reserve == 0 || other_reserve == 0 {
        return None;
    }
    let fee = fee_of(amount_in, fee_bps)?;
    let net = amount_in.checked_sub(fee)?;
    if net == 0 {
        return None;
    }
    let denom = other_reserve.checked_add(net)?;
    // shares_out = net + floor(buy_reserve*net/denom)  (floored -> favours the pool)
    let extra = mul_div(buy_reserve, net, denom)?;
    let shares_out = net.checked_add(extra)?;
    // Derive reserves consistently from the complete-set mint and shares handed
    // out: O' = O + net ; B' = B + net - shares_out (= B - extra). Deriving B'
    // this way (instead of an independent floor of B*O/denom) keeps share/reserve
    // accounting exact and guarantees the product never decreases.
    let new_other_reserve = denom;
    let new_buy_reserve = buy_reserve.checked_sub(extra)?;
    Some(BuyResult {
        shares_out,
        new_buy_reserve,
        new_other_reserve,
        fee,
    })
}

/// Sell `shares_in` of the bought outcome back to the AMM.
///
/// Returns the collateral paid out (after fee) and the post-trade reserves.
pub fn sell(
    shares_in: u128,
    buy_reserve: u128,
    other_reserve: u128,
    fee_bps: u16,
) -> Option<SellResult> {
    if shares_in == 0 || buy_reserve == 0 || other_reserve == 0 {
        return None;
    }
    // Solve ret^2 - (B+s+O)*ret + s*O = 0 for the smaller (physical) root.
    let b_plus_s = buy_reserve.checked_add(shares_in)?;
    let lin = b_plus_s.checked_add(other_reserve)?; // B + s + O
    let so = shares_in.checked_mul(other_reserve)?; // s * O
    let disc = lin.checked_mul(lin)?.checked_sub(so.checked_mul(4)?)?;
    let root = isqrt(disc);
    let gross = lin.checked_sub(root)? / 2; // ret (collateral before fee)
    if gross == 0 || gross > other_reserve {
        return None;
    }
    let fee = fee_of(gross, fee_bps)?;
    let amount_out = gross.checked_sub(fee)?;
    // B' = B + s - ret ; O' = O - ret
    let new_buy_reserve = b_plus_s.checked_sub(gross)?;
    let new_other_reserve = other_reserve.checked_sub(gross)?;
    Some(SellResult {
        amount_out,
        new_buy_reserve,
        new_other_reserve,
        fee,
    })
}

/// Spot price of the bought outcome, scaled by 1e6 (so 500_000 == 0.5).
pub fn price_micro(buy_reserve: u128, other_reserve: u128) -> Option<u128> {
    let sum = buy_reserve.checked_add(other_reserve)?;
    // price of an outcome = opposite_reserve / sum
    mul_div(other_reserve, 1_000_000, sum)
}

#[cfg(test)]
mod tests {
    use super::*;

    const FUND: u128 = 1_000_000_000; // 1000 USDC (6 dp)

    #[test]
    fn isqrt_matches_floor() {
        assert_eq!(isqrt(0), 0);
        assert_eq!(isqrt(1), 1);
        assert_eq!(isqrt(3), 1);
        assert_eq!(isqrt(4), 2);
        assert_eq!(isqrt(99), 9);
        assert_eq!(isqrt(100), 10);
        assert_eq!(isqrt(u128::from(u64::MAX)), 4_294_967_295); // floor(sqrt(2^64-1))
    }

    #[test]
    fn buy_preserves_product_invariant() {
        let r = buy(100_000_000, FUND, FUND, 0).unwrap();
        // product preserved (allowing floor rounding in our favour, i.e. >= k)
        let k0 = FUND * FUND;
        let k1 = r.new_buy_reserve * r.new_other_reserve;
        assert!(k1 >= k0, "invariant must not decrease: {k1} >= {k0}");
        // other reserve grew by exactly net
        assert_eq!(r.new_other_reserve, FUND + 100_000_000);
    }

    #[test]
    fn buy_gives_more_than_one_to_one_when_cheap() {
        // At 0.5 price, 100 USDC should buy > 100 shares (price < 1).
        let r = buy(100_000_000, FUND, FUND, 0).unwrap();
        assert!(r.shares_out > 100_000_000, "got {}", r.shares_out);
    }

    #[test]
    fn buy_moves_price_in_favour() {
        let p0 = price_micro(FUND, FUND).unwrap();
        let r = buy(200_000_000, FUND, FUND, 0).unwrap();
        let p1 = price_micro(r.new_buy_reserve, r.new_other_reserve).unwrap();
        assert_eq!(p0, 500_000);
        assert!(p1 > p0, "buying should raise the bought-side price: {p1} > {p0}");
    }

    #[test]
    fn buy_then_sell_roundtrip_does_not_profit() {
        // Buy, then immediately sell the shares back; you must not get more out
        // than you put in (no fee). This guards the inverse math.
        let amount_in = 50_000_000u128;
        let b = buy(amount_in, FUND, FUND, 0).unwrap();
        let s = sell(b.shares_out, b.new_buy_reserve, b.new_other_reserve, 0).unwrap();
        assert!(
            s.amount_out <= amount_in,
            "roundtrip profit detected: out {} > in {}",
            s.amount_out,
            amount_in
        );
        // and it should be close (within rounding dust)
        assert!(s.amount_out + 10 >= amount_in, "excessive loss: {}", s.amount_out);
    }

    #[test]
    fn fee_is_taken_on_buy() {
        let r = buy(100_000_000, FUND, FUND, 100).unwrap(); // 1%
        assert_eq!(r.fee, 1_000_000);
    }

    #[test]
    fn zero_inputs_rejected() {
        assert!(buy(0, FUND, FUND, 0).is_none());
        assert!(buy(100, 0, FUND, 0).is_none());
        assert!(sell(0, FUND, FUND, 0).is_none());
    }

    #[test]
    fn sell_cannot_drain_more_than_other_reserve() {
        // Selling a huge number of shares is bounded by the other reserve.
        let r = sell(FUND * 100, FUND, FUND, 0);
        // Either bounded-out or rejected; never panics / never exceeds reserve.
        if let Some(s) = r {
            assert!(s.new_other_reserve <= FUND);
        }
    }
}
