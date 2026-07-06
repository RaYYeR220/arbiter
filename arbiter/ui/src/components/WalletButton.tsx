import { useState, useRef, useEffect } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { truncate, copy } from "../lib/format";
import { useToast } from "../lib/toast";

export function WalletButton() {
  const { publicKey, disconnect, connecting } = useWallet();
  const { setVisible } = useWalletModal();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  if (!publicKey) {
    return (
      <button className="wallet connect" onClick={() => setVisible(true)} disabled={connecting}>
        {connecting ? "Connecting…" : "Connect Wallet"}
      </button>
    );
  }

  const addr = publicKey.toBase58();
  return (
    <div className="wallet-wrap" ref={wrapRef}>
      <div className="wallet" onClick={() => setOpen((o) => !o)} title="Wallet menu">
        <span className="dot" />
        <span>Wallet</span>
        <span className="addr">{truncate(addr)}</span>
      </div>
      {open && (
        <div className="wallet-menu">
          <div className="addr-full">{addr}</div>
          <button
            onClick={() => {
              void copy(addr);
              toast("Address copied");
              setOpen(false);
            }}
          >
            ⧉ Copy address
          </button>
          <button
            onClick={() => {
              void disconnect();
              setOpen(false);
            }}
          >
            ⏏ Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
