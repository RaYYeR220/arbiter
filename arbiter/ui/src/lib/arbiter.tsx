import { createContext, useContext, useMemo, useState, useCallback, type ReactNode } from "react";
import { AnchorProvider, type Wallet } from "@coral-xyz/anchor";
import { useConnection, useAnchorWallet } from "@solana/wallet-adapter-react";
import { Connection, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { ArbiterClient, resolveConfig, type ArbiterConfig } from "@arbiter/sdk";

/** A no-op wallet so the client can read accounts before a wallet connects. */
const READONLY_WALLET: Wallet = {
  publicKey: PublicKey.default,
  payer: undefined as never,
  signTransaction<T extends Transaction | VersionedTransaction>(): Promise<T> {
    return Promise.reject(new Error("read-only: connect a wallet to sign"));
  },
  signAllTransactions<T extends Transaction | VersionedTransaction>(): Promise<T[]> {
    return Promise.reject(new Error("read-only: connect a wallet to sign"));
  },
};

interface ArbiterCtx {
  client: ArbiterClient;
  config: ArbiterConfig;
  connection: Connection;
  /** Connected wallet pubkey, or null when read-only. */
  wallet: PublicKey | null;
  connected: boolean;
  /** Bump after a mutation to trigger dependent re-fetches. */
  epoch: number;
  refresh: () => void;
}

const Ctx = createContext<ArbiterCtx | null>(null);

export function ArbiterProvider({ children }: { children: ReactNode }) {
  const { connection } = useConnection();
  const anchorWallet = useAnchorWallet();
  const [epoch, setEpoch] = useState(0);
  const refresh = useCallback(() => setEpoch((e) => e + 1), []);

  const config = useMemo(() => resolveConfig("devnet"), []);

  const client = useMemo(() => {
    const provider = new AnchorProvider(
      connection,
      (anchorWallet as Wallet | undefined) ?? READONLY_WALLET,
      { commitment: "confirmed" },
    );
    return new ArbiterClient(provider, config);
  }, [connection, anchorWallet, config]);

  const value: ArbiterCtx = {
    client,
    config,
    connection,
    wallet: anchorWallet?.publicKey ?? null,
    connected: !!anchorWallet,
    epoch,
    refresh,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useArbiter(): ArbiterCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useArbiter must be used within <ArbiterProvider>");
  return v;
}
