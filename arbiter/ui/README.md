# Arbiter — web app

The trading interface for **Arbiter**, the trustless World Cup prediction market on
Solana. A non-custodial dApp where anyone can open a market, trade YES/NO on real
match statistics against a constant-product AMM, and watch markets settle themselves
from a cryptographic Merkle proof — no operator, no multisig, no dispute window.

## Screens

| Route | What |
| --- | --- |
| `/` | Market discovery — every on-chain market, live AMM-implied prices, filters. |
| `/market/:address` | Trade desk — YES/NO split-flap board, live buy/sell quotes, position, and the trustless settlement panel. |
| `/create` | Open a market — pick a fixture + stat, set the opening odds, seed the AMM. |
| `/portfolio` | Your positions across every market, with one-click claim on resolved winners. |
| `/oracle` | How settlement works — the on-chain verification pipeline and the permissionless keeper. |

## Stack

- **React + Vite + TypeScript**, React Router.
- **@solana/web3.js** + **@coral-xyz/anchor** through the local **`@arbiter/sdk`** (client + AMM
  pricing) — buy/sell quotes are computed by the exact same integer math the program runs.
- **@solana/wallet-adapter** with Wallet Standard auto-detection (Phantom, Solflare, Backpack).
- A bespoke split-flap "stadium board" design system — no UI framework.

## Run

```bash
npm install
npm run dev          # http://localhost:5173
```

```bash
npm run build        # typecheck + production bundle
npm run preview
```

### Environment

| Variable | Purpose | Default |
| --- | --- | --- |
| `VITE_RPC_URL` | Solana devnet RPC for reads (market list, account fetches). Wallet writes are signed and sent by the wallet. | public devnet endpoint |

Copy `.env.example` to `.env.local` and set `VITE_RPC_URL` to a private devnet endpoint —
the public one is rate-limited. Never commit a key.

## Notes

- Targets Solana devnet, where the TxLINE oracle runs its integration deployment.
- Connect a devnet wallet with some SOL (and the market's collateral token) to trade. The
  default collateral is devnet USDC (faucet: faucet.circle.com); demo markets may use any SPL
  mint, shown as `TOKEN`.
- Prices are AMM-implied probabilities, not financial advice. Markets settle solely from
  cryptographic proofs of TxLINE oracle data — no operator can override a resolved market.

## License

MIT
