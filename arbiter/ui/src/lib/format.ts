import type { PublicKey } from "@solana/web3.js";
import BN from "bn.js";

/** USDC / share base-unit precision (6 dp), matching the on-chain program. */
export const DECIMALS = 6;
export const UNIT = 1_000_000n;

export function toBig(x: BN | bigint | number | string): bigint {
  if (typeof x === "bigint") return x;
  if (BN.isBN(x)) return BigInt(x.toString());
  return BigInt(Math.trunc(Number(x)).toString());
}

/** base units (bigint) -> human number (float) */
export function fromUnits(x: BN | bigint | number | string, decimals = DECIMALS): number {
  return Number(toBig(x)) / 10 ** decimals;
}

/** human number -> base units (bigint) */
export function toUnits(x: number | string, decimals = DECIMALS): bigint {
  const n = typeof x === "string" ? parseFloat(x) : x;
  if (!isFinite(n) || n <= 0) return 0n;
  // avoid float drift by going through a fixed string
  const [int, frac = ""] = n.toFixed(decimals).split(".");
  return BigInt(int + frac.padEnd(decimals, "0").slice(0, decimals));
}

export function fmt(n: number, d = 2): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Compact USD from base units: $48,200 / $1.2M */
export function fmtUsd(x: BN | bigint | number, opts: { compact?: boolean; cents?: boolean } = {}): string {
  const v = fromUnits(x);
  if (opts.compact && v >= 100_000) {
    return "$" + new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v);
  }
  return "$" + fmt(v, opts.cents ? 2 : v >= 1000 ? 0 : 2);
}

/** Format a share quantity from base units (no $). */
export function fmtShares(x: BN | bigint | number, d = 2): string {
  return fmt(fromUnits(x), d);
}

/** Plain integer with thousands separators, from base units. */
export function fmtUnitsInt(x: BN | bigint | number): string {
  return Math.round(fromUnits(x)).toLocaleString("en-US");
}

export function truncate(pk: PublicKey | string, head = 4, tail = 4): string {
  const s = typeof pk === "string" ? pk : pk.toBase58();
  if (s.length <= head + tail + 1) return s;
  return `${s.slice(0, head)}…${s.slice(-tail)}`;
}

export function explorer(addressOrTx: string, kind: "address" | "tx" = "address", cluster = "devnet"): string {
  return `https://explorer.solana.com/${kind}/${addressOrTx}?cluster=${cluster}`;
}

/** price 0..1 -> "62" cents */
export function cents(p: number): string {
  return String(Math.round(p * 100));
}
export function pct(p: number, d = 0): string {
  return `${(p * 100).toFixed(d)}%`;
}

/** seconds since epoch -> "T−02:14:33" countdown, or status text once elapsed. */
export function countdown(resolveSec: number, nowMs = Date.now()): string {
  const diff = resolveSec - Math.floor(nowMs / 1000);
  if (diff <= 0) return "FULL TIME";
  const h = String(Math.floor(diff / 3600)).padStart(2, "0");
  const m = String(Math.floor((diff % 3600) / 60)).padStart(2, "0");
  const s = String(Math.floor(diff % 60)).padStart(2, "0");
  return `T−${h}:${m}:${s}`;
}

/** seconds since epoch -> "30 Jun, 22:00 UTC" */
export function fmtTimeUTC(sec: number): string {
  const d = new Date(sec * 1000);
  const day = d.getUTCDate();
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${day} ${mon}, ${hh}:${mm} UTC`;
}

export async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    /* clipboard may be unavailable; ignore */
  }
}
