/**
 * Client-side mirror of the on-chain constant-product AMM (`fpmm.rs`).
 *
 * Pure integer (`bigint` = u128) math, byte-for-byte identical to the program so
 * a UI can preview an exact quote — shares out, average price, post-trade spot —
 * before signing. The on-chain trade is always the source of truth; this is for
 * display and slippage-bound computation only.
 */

const BPS_DENOM = 10_000n;
const MICRO = 1_000_000n;

/** `floor(a * b / c)`, or null on divide-by-zero. */
function mulDiv(a: bigint, b: bigint, c: bigint): bigint | null {
  if (c === 0n) return null;
  return (a * b) / c;
}

/** Integer square root (floor) via Newton's method — mirrors `fpmm::isqrt`. */
export function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  return x;
}

function feeOf(amount: bigint, feeBps: number): bigint | null {
  return mulDiv(amount, BigInt(feeBps), BPS_DENOM);
}

export interface BuyQuote {
  sharesOut: bigint;
  newBuyReserve: bigint;
  newOtherReserve: bigint;
  fee: bigint;
}

export interface SellQuote {
  amountOut: bigint;
  newBuyReserve: bigint;
  newOtherReserve: bigint;
  fee: bigint;
}

/**
 * Buy `amountIn` collateral worth of the bought outcome. Returns shares minted
 * and post-trade reserves, or null on degenerate input. Mirrors `fpmm::buy`.
 */
export function buy(
  amountIn: bigint,
  buyReserve: bigint,
  otherReserve: bigint,
  feeBps: number,
): BuyQuote | null {
  if (amountIn <= 0n || buyReserve <= 0n || otherReserve <= 0n) return null;
  const fee = feeOf(amountIn, feeBps);
  if (fee === null) return null;
  const net = amountIn - fee;
  if (net <= 0n) return null;
  const denom = otherReserve + net;
  const extra = mulDiv(buyReserve, net, denom);
  if (extra === null) return null;
  const sharesOut = net + extra;
  return {
    sharesOut,
    newOtherReserve: denom,
    newBuyReserve: buyReserve - extra,
    fee,
  };
}

/**
 * Sell `sharesIn` of the bought outcome back to the AMM. Returns collateral paid
 * (after fee) and post-trade reserves, or null. Mirrors `fpmm::sell`.
 */
export function sell(
  sharesIn: bigint,
  buyReserve: bigint,
  otherReserve: bigint,
  feeBps: number,
): SellQuote | null {
  if (sharesIn <= 0n || buyReserve <= 0n || otherReserve <= 0n) return null;
  const bPlusS = buyReserve + sharesIn;
  const lin = bPlusS + otherReserve; // B + s + O
  const so = sharesIn * otherReserve; // s * O
  const disc = lin * lin - so * 4n;
  if (disc < 0n) return null;
  const root = isqrt(disc);
  const gross = (lin - root) / 2n; // collateral before fee
  if (gross <= 0n || gross > otherReserve) return null;
  const fee = feeOf(gross, feeBps);
  if (fee === null) return null;
  return {
    amountOut: gross - fee,
    newBuyReserve: bPlusS - gross,
    newOtherReserve: otherReserve - gross,
    fee,
  };
}

/** Spot price of the bought outcome, scaled by 1e6 (500_000 == 0.5). */
export function priceMicro(buyReserve: bigint, otherReserve: bigint): bigint | null {
  const sum = buyReserve + otherReserve;
  return mulDiv(otherReserve, MICRO, sum);
}

// --- UI conveniences --------------------------------------------------------

const toBig = (x: bigint | number | string): bigint => BigInt(x.toString());

/** YES/NO spot prices (0..1 floats) from a market's reserves. */
export function spotPrices(reserveYes: bigint | number | string, reserveNo: bigint | number | string): {
  yes: number;
  no: number;
} {
  const y = toBig(reserveYes);
  const n = toBig(reserveNo);
  const py = priceMicro(y, n);
  const pn = priceMicro(n, y);
  return {
    yes: py === null ? 0 : Number(py) / 1e6,
    no: pn === null ? 0 : Number(pn) / 1e6,
  };
}

export interface TradePreview {
  /** Shares received (buy) or collateral received (sell), base units. */
  out: bigint;
  /** Protocol fee taken, base units. */
  fee: bigint;
  /** Average price paid per share (buy) or received per share (sell), 0..1. */
  avgPrice: number;
  /** Bought-outcome spot price after the trade, 0..1. */
  spotAfter: number;
  /** Slippage-protected bound, given `slippageBps` tolerance. */
  bound: bigint;
}

/**
 * Full buy preview for the trade panel: shares out, avg price, post-trade spot,
 * and the `minSharesOut` to pass for a given slippage tolerance.
 */
export function previewBuy(
  amountIn: bigint,
  side: "yes" | "no",
  reserveYes: bigint,
  reserveNo: bigint,
  feeBps: number,
  slippageBps = 100,
): TradePreview | null {
  const [b, o] = side === "yes" ? [reserveYes, reserveNo] : [reserveNo, reserveYes];
  const q = buy(amountIn, b, o, feeBps);
  if (!q) return null;
  const net = amountIn - q.fee;
  const avgPrice = q.sharesOut === 0n ? 0 : Number(net) / Number(q.sharesOut);
  const spot = priceMicro(q.newBuyReserve, q.newOtherReserve);
  return {
    out: q.sharesOut,
    fee: q.fee,
    avgPrice,
    spotAfter: spot === null ? 0 : Number(spot) / 1e6,
    bound: (q.sharesOut * BigInt(10_000 - slippageBps)) / 10_000n,
  };
}

/**
 * Full sell preview: collateral out, avg price, post-trade spot, and the
 * `minAmountOut` to pass for a given slippage tolerance.
 */
export function previewSell(
  sharesIn: bigint,
  side: "yes" | "no",
  reserveYes: bigint,
  reserveNo: bigint,
  feeBps: number,
  slippageBps = 100,
): TradePreview | null {
  const [b, o] = side === "yes" ? [reserveYes, reserveNo] : [reserveNo, reserveYes];
  const q = sell(sharesIn, b, o, feeBps);
  if (!q) return null;
  const avgPrice = sharesIn === 0n ? 0 : Number(q.amountOut + q.fee) / Number(sharesIn);
  const spot = priceMicro(q.newBuyReserve, q.newOtherReserve);
  return {
    out: q.amountOut,
    fee: q.fee,
    avgPrice,
    spotAfter: spot === null ? 0 : Number(spot) / 1e6,
    bound: (q.amountOut * BigInt(10_000 - slippageBps)) / 10_000n,
  };
}
