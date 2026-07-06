import { useMemo, type ReactNode } from "react";
import { clusterApiUrl } from "@solana/web3.js";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { ArbiterProvider } from "./arbiter";
import { ToastProvider } from "./toast";

import "@solana/wallet-adapter-react-ui/styles.css";

/**
 * Stacks wallet, connection, Arbiter client and toast providers. We pass no
 * explicit adapters — Phantom, Solflare, Backpack et al. register via the
 * Wallet Standard and are auto-detected, avoiding the heavy (and broken on
 * Windows) `wallet-adapter-wallets` meta-package.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  const endpoint = useMemo(
    () => (import.meta.env.VITE_RPC_URL as string | undefined) || clusterApiUrl("devnet"),
    [],
  );

  return (
    <ConnectionProvider endpoint={endpoint} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <ArbiterProvider>
            <ToastProvider>{children}</ToastProvider>
          </ArbiterProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
