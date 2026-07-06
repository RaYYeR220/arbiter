import { useEffect, useState, useCallback } from "react";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { spotPrices, sideIsYes, type MarketAccount, type PositionAccount } from "@arbiter/sdk";
import { useArbiter } from "./arbiter";
import { marketView, type MarketView } from "./fixtures";
import { toBig } from "./format";

export interface MarketRow {
  address: PublicKey;
  account: MarketAccount;
  view: MarketView;
  prices: { yes: number; no: number };
  status: "open" | "resolved";
  /** true = YES won, false = NO won, null = still open */
  outcomeYes: boolean | null;
}

export function toRow(address: PublicKey, account: MarketAccount): MarketRow {
  const prices = spotPrices(account.reserveYes.toString(), account.reserveNo.toString());
  const status = "resolved" in account.status ? "resolved" : "open";
  const outcomeYes = account.outcome ? sideIsYes(account.outcome) : null;
  return { address, account, view: marketView(account), prices, status, outcomeYes };
}

function liquidity(r: MarketRow): bigint {
  return toBig(r.account.collateral);
}

type AnyClient = { allMarkets: () => Promise<{ address: PublicKey; account: MarketAccount }[]> };

async function fetchSortedMarkets(client: AnyClient, tries = 3): Promise<MarketRow[]> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const all = await client.allMarkets();
      const mapped = all.map((m) => toRow(m.address, m.account));
      mapped.sort((a, b) => {
        if (a.status !== b.status) return a.status === "open" ? -1 : 1;
        const d = liquidity(b) - liquidity(a);
        return d > 0n ? 1 : d < 0n ? -1 : 0;
      });
      return mapped;
    } catch (e) {
      lastErr = e;
      // public devnet RPC rate-limits; back off and retry before giving up
      await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
  }
  throw lastErr;
}

// Shared single-flight cache so the ticker and the list (and any page) reuse one
// fetch per epoch instead of each hammering the rate-limited RPC independently.
let sharedKey = "";
let sharedPromise: Promise<MarketRow[]> | null = null;

function loadMarketsShared(client: AnyClient, key: string): Promise<MarketRow[]> {
  if (sharedKey === key && sharedPromise) return sharedPromise;
  sharedKey = key;
  sharedPromise = fetchSortedMarkets(client).catch((e) => {
    if (sharedKey === key) sharedPromise = null; // allow a later retry
    throw e;
  });
  return sharedPromise;
}

/** All on-chain markets, newest/most-liquid first, open before resolved. */
export function useMarkets() {
  const { client, epoch } = useArbiter();
  const [rows, setRows] = useState<MarketRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      setRows(await loadMarketsShared(client, String(epoch)));
    } catch (e) {
      setError((e as Error).message);
      setRows([]);
    }
  }, [client, epoch]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { rows, loading: rows === null, error, reload };
}

/** A single market by address (base58). */
export function useMarket(address: string | undefined) {
  const { client, epoch } = useArbiter();
  const [row, setRow] = useState<MarketRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!address) return;
    setLoading(true);
    setError(null);
    try {
      const pk = new PublicKey(address);
      const account = await client.fetchMarket(pk);
      setRow(toRow(pk, account));
    } catch (e) {
      setError((e as Error).message);
      setRow(null);
    } finally {
      setLoading(false);
    }
  }, [client, address]);

  useEffect(() => {
    void reload();
  }, [reload, epoch]);

  return { row, loading, error, reload };
}

/** The connected wallet's position in a market (null when none / disconnected). */
export function usePosition(address: PublicKey | undefined) {
  const { client, wallet, epoch } = useArbiter();
  const [position, setPosition] = useState<PositionAccount | null>(null);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!address || !wallet) {
      setPosition(null);
      return;
    }
    setLoading(true);
    try {
      setPosition(await client.fetchPosition(address, wallet));
    } catch {
      setPosition(null);
    } finally {
      setLoading(false);
    }
  }, [client, address, wallet]);

  useEffect(() => {
    void reload();
  }, [reload, epoch]);

  return { position, loading, reload };
}

/** SPL token balance (base units) of the connected wallet for a mint. */
export function useTokenBalance(mint: PublicKey | undefined) {
  const { connection, wallet, epoch } = useArbiter();
  const [balance, setBalance] = useState<bigint | null>(null);

  const reload = useCallback(async () => {
    if (!mint || !wallet) {
      setBalance(null);
      return;
    }
    try {
      const ata = getAssociatedTokenAddressSync(mint, wallet);
      const bal = await connection.getTokenAccountBalance(ata);
      setBalance(BigInt(bal.value.amount));
    } catch {
      setBalance(0n); // no ATA yet
    }
  }, [connection, mint, wallet]);

  useEffect(() => {
    void reload();
  }, [reload, epoch]);

  return { balance, reload };
}
