# Arbiter

**Trustless, instant, dispute-free settlement for on-chain sports prediction markets — on Solana.**

Prediction markets have a large on-chain footprint, but their weakest link is
**resolution**: almost every protocol reintroduces trust — a multisig that
declares the winner, an optimistic token-vote, or a price feed that can't answer
*"did Argentina win?"*. Arbiter takes a fourth path.

The data provider (TxODDS' **TxLINE**) publishes a Merkle root of each batch of
match data to Solana. To settle a market, anyone submits the Merkle proof for the
relevant stat; Arbiter verifies it **on-chain** via a CPI into TxLINE's
`validate_stat`, and **enforces the returned result**. If the proof is authentic
and the market's condition holds, funds move — otherwise the transaction reverts.
No operator, no vote, no dispute window.

## Demo

▶️ **[Watch the demo video](https://youtu.be/M7pqhhXINmE)** — a two-minute
tour: the live markets board, the on-chain settlement-security proof, and the
odds-seeded auto-listing factory.

## Why it stands out

- **Settlement is enforced, not assumed.** The verifier returns its result as a
  boolean and does *not* revert on a false predicate — so Arbiter reads that
  return value and requires `true`. Proven on-chain: on a market whose claimed
  side is false, `settle` is **rejected with `PredicateFailed`** while the correct
  side settles. The losing side cannot resolve a market to itself.
- **It consumes both halves of TxODDS.** An auto-listing **factory** reads
  TxODDS' de-margined price feed and opens total over/under markets whose
  **opening odds are seeded from the book itself** (not a naive 50/50); the same
  provider's Merkle proof then settles them.
- **Agent-ready.** An **MCP server** exposes markets, quotes, and odds to an AI
  agent as read-only tools.
- **Reviewed.** 21 passing tests (AMM golden-vectors + LiteSVM lifecycle,
  including 3 that prove the settlement security fix), plus a self-audit of the
  standard Solana/AMM bug classes.

## Live on Solana devnet

- **Live app** — **[rayyer220.github.io/arbiter](https://rayyer220.github.io/arbiter/)** (reads live markets from devnet; connect any Solana wallet to trade)
- **Program** [`5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY`](https://explorer.solana.com/address/5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY?cluster=devnet)
- **Settlement transcript, odds-seeded markets, and the security proof** —
  transaction links in [`arbiter/DEPLOYMENTS.md`](./arbiter/DEPLOYMENTS.md).

## Layout

| Path | What |
| --- | --- |
| [`arbiter/`](./arbiter) | The product — Anchor program, TypeScript SDK, web app, and MCP server. Start at [`arbiter/README.md`](./arbiter/README.md). |
| [`txline-sdk/`](./txline-sdk) | Shared TypeScript core for TxLINE — guest auth, REST/stream clients, and the `validate_stat` proof builder Arbiter settles through. |

## Quickstart

```bash
# Program: build + test (21/21)
cd arbiter/programs/mock-oracle && cargo build-sbf   # test-only mock oracle
cd ../arbiter && cargo build-sbf && cargo test

# SDK + web app
cd ../../sdk && npm install && npm run typecheck
cd ../ui && npm install && npm run dev
```

## Built with

Solana · Anchor · SPL Token · TxODDS **TxLINE** on-chain sports oracle
(`txoracle` `validate_stat` Merkle verification). Built for the TxODDS × Solana
World Cup hackathon, Track 1 — *Prediction Markets & Settlement*.

## License

MIT — see [`LICENSE`](./LICENSE).
