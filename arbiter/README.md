# Arbiter

**Trustless, instant, dispute-free settlement for on-chain sports prediction markets.**

Arbiter is a non-custodial prediction-market protocol on Solana whose markets
**resolve themselves** by cryptographically verifying a sports-data provider's
Merkle-anchored match results on-chain. No operator presses a button, no
multisig council votes, no optimistic dispute window — settlement is a pure
function of a cryptographic proof.

## The problem it solves

Prediction markets have a $2B+ on-chain footprint, but their weakest link is
**resolution**. Every existing approach reintroduces trust:

- **Trusted operator / multisig** — a team or council declares the outcome
  (Monaco Protocol, Drift BET). You trust them not to err or collude.
- **Optimistic / human oracle** — propose-and-dispute with token voting (UMA,
  Reality.eth/Kleros). Slow, gameable, and socially contestable — a single
  market once put a $60M+ result to a token vote.
- **Price-feed only** — fine for "BTC > $100k", useless for "did Argentina win".

Arbiter takes a fourth path: the data provider (TxODDS' **TxLINE**) publishes a
Merkle root of each batch of match data to Solana. To settle, anyone submits the
Merkle proof for the relevant stat; Arbiter verifies it **on-chain** against that
published root via a CPI into TxLINE's `validate_stat` instruction. If the proof
is authentic and the market's condition holds, funds move. Otherwise the
transaction reverts. The result is settlement that is **trustless, instant, and
free of disputes**.

## How it works

A market is a binary **over/under** on a World Cup match statistic, e.g.
*"Argentina goals Over 1.5"* (a single team's goals) or *"Total goals Over 2.5"*
(a two-stat combined market, P1 goals + P2 goals).

```
 create_market ──► AMM (YES/NO reserves) ◄── buy / sell  (constant-product, USDC)
       │                                            │
       │  resolve_time reached                      │ positions
       ▼                                            ▼
   settle(proof, side) ──CPI──► txoracle.validate_stat ──► verifies 3-stage
       │                         (Merkle proof vs on-chain root + predicate)     Merkle proof
       │  success = predicate held on authentic data
       ▼
   market.outcome set ──► claim ──► winners redeem the vault pro-rata
```

- **Liquidity & trading** — a constant-product (FPMM) AMM prices YES/NO shares.
  The creator sets the **opening odds**, so a market opens at a fair starting
  price instead of a forced 50/50. Collateral is USDC (or any SPL mint).
- **Markets** — single-stat over/under, or **combined** markets that add (or
  subtract) two stats for totals like over/under 2.5 total goals.
- **Settlement** — permissionless. The claimant submits the TxLINE proof and the
  side they claim won. Arbiter builds the predicate (`P` for YES, the integer
  complement `¬P` for NO) and CPIs `validate_stat`. A forged proof **reverts**;
  a valid proof returns the predicate result as a boolean, which Arbiter
  **enforces on-chain** — `settle` reverts with `PredicateFailed` unless the
  oracle returned `true`. So neither a fake proof nor a false claim can resolve a
  market; the losing side cannot settle to itself (proven on-chain — see
  [`DEPLOYMENTS.md`](./DEPLOYMENTS.md#settlement-security--the-predicate-is-enforced-and-proven)).
  A finality gate (`proof.ts ≥ resolve_time`) ensures the proven stat is from the
  settled phase of the match.
- **Payout** — winning shares redeem the vault pro-rata, so the pool is always
  solvent and the final claimant sweeps any rounding dust.

**Trust model:** Arbiter trusts only TxLINE's on-chain Merkle root (the data
provider already commits it). It pins the verifier program at market creation,
so settlement can only ever CPI into the genuine `txoracle`.

## Proof

- **Program (Solana devnet):**
  [`5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY`](https://explorer.solana.com/address/5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY?cluster=devnet)
  (deployed & verifiable; see [`DEPLOYMENTS.md`](./DEPLOYMENTS.md)).
- **Tests:** 21 passing — 9 AMM golden-vector unit tests + 12 LiteSVM
  integration tests (`cargo test`), including 3 that prove `settle` **rejects a
  false / empty oracle result** (the security fix, via a mock oracle).
- **Live transcript:** create → buy → sell driven through the SDK against the
  deployed program — transaction links in [`DEPLOYMENTS.md`](./DEPLOYMENTS.md).
- **Real settlement:** a genuine trustless settle on devnet — the `settle` CPIs
  `validate_stat`, which verifies a 3-stage Merkle proof and returns `true`; the
  market flips `Resolved`. Two-stat (total) markets settle the same way.
- **Settlement security, proven on-chain:** on a market whose YES predicate is
  false, `settle YES` is **rejected with `PredicateFailed`** while the correct
  side settles — the losing side cannot force its own outcome
  ([`DEPLOYMENTS.md`](./DEPLOYMENTS.md#settlement-security--the-predicate-is-enforced-and-proven)).

## Repo layout

| Path | What |
| --- | --- |
| `programs/arbiter` | The Anchor program (markets, AMM, settlement CPI, escrow). |
| `sdk` | TypeScript client (`ArbiterClient`) + AMM pricing + **auto-listing factory** (odds → markets) + permissionless settlement **keeper**. |
| `ui` | The web app — discovery, trade desk, market creation, portfolio, oracle/keeper. |
| `mcp` | **MCP server** — exposes Arbiter to an AI agent as read-only tools (list/inspect/quote markets, read TxODDS odds, plan factory markets). |
| `idls/txoracle.json` | Vendored TxLINE oracle IDL used for the settlement CPI. |

## Quickstart

```bash
# Program — build all programs (incl. the test-only mock oracle) + test → 21/21.
# Run from this directory (the Anchor workspace root):
anchor build && cargo test
# On a box where `anchor build` can't run, build with cargo directly instead:
#   (cd programs/mock-oracle && cargo build-sbf) && (cd programs/arbiter && cargo build-sbf && cargo test)

# SDK
cd sdk && npm install && npm run typecheck

# Web app
cd ../ui && npm install && npm run dev
```

```ts
import { ArbiterClient, resolveConfig, Side, Comparison, Combine } from "@arbiter/sdk";

const arbiter = new ArbiterClient(provider, resolveConfig("devnet"));

// "Total goals Over 2.5", opening at 55% YES
const { market } = await arbiter.createMarket({
  marketId, fixtureId,
  statKey: 1, statPeriod: 0,            // home goals
  statKey2: 2, statPeriod2: 0, combine: Combine.add(), // + away goals = total
  comparison: Comparison.greaterThan(), threshold: 2,  // Over 2.5
  resolveTime, feeBps: 100, funding: 1_000_000_000n, openingYesBps: 5500,
});
await arbiter.buy(market, Side.yes(), 100_000_000n);
// after the match, anyone settles with a TxLINE proof:
await arbiter.settle(market, Side.yes(), statValidationProof);
await arbiter.claim(market);
```

Arbiter runs on **two keepers and zero operators**:

- **Auto-listing factory** (`sdk/src/factory.ts`, `npm run factory`) reads
  TxODDS' own **de-margined price feed** and lists a slate of total over/under
  markets per fixture — **opening odds seeded from the book itself**, so the
  first trade is priced at the market consensus rather than a naive 50/50. Each
  market spec has a deterministic address, so the keeper is idempotent. This
  consumes *both* halves of TxODDS' product: the odds feed opens the market, the
  Merkle proof settles it. (Live markets in [`DEPLOYMENTS.md`](./DEPLOYMENTS.md).)
- **Settlement keeper** (`sdk/keeper`) watches every open market and auto-settles
  it the moment a proof is available.

Together they turn Arbiter into a hands-off market layer other UIs can build on.

## Security

Settlement is the trust boundary, so it is **enforced, not assumed**:

- **Verifier pinned at creation** — a market can only ever CPI into a known
  TxLINE `txoracle` (`is_known_oracle`); a counterfeit verifier is rejected.
- **Predicate enforced on-chain** — `validate_stat` returns its result as a
  boolean and does *not* revert on a false predicate, so `settle` reads the CPI
  return value and requires `true` (else `PredicateFailed`); a forged/unanchored
  Merkle proof reverts inside the verifier. **Neither a fake proof nor a false
  claim can resolve a market** — the losing side cannot settle to itself (proven
  on devnet, see [`DEPLOYMENTS.md`](./DEPLOYMENTS.md#settlement-security--the-predicate-is-enforced-and-proven)).
- **Exact complement** — YES uses predicate `P`, NO uses the integer complement
  `¬P`; the two partition every outcome, so exactly one side can ever settle.
- **Finality gate** — `now ≥ resolve_time` *and* `proof.ts ≥ resolve_time`.
- **Solvent by construction** — winners redeem the vault pro-rata
  (`collateral × shares / winning_supply`); the payouts can never exceed the
  vault, the last claimant sweeps rounding dust, and internal `collateral`
  accounting moves 1:1 with every vault transfer.

Self-reviewed for the standard Solana/AMM bug classes — AMM accounting &
rounding (golden-vector + no-profit-roundtrip tests), access control, reentrancy
(classic SPL only, no transfer hooks), checked-math overflow, and the settlement
path above.

## Honest limitations

- Ships on **devnet** (the data provider runs a devnet deployment for
  integration; markets settle against it).
- **No settlement → no auto-refund.** If a fixture never yields a provable stat,
  an unsettled market's funds stay locked — there is no timeout refund. TxLINE
  anchors batch roots continuously for live fixtures; a grace-period refund is
  documented future work.
- **Collateral must be a standard SPL mint.** Fee-on-transfer or rebasing tokens
  would desync the internal `collateral` accounting from the vault balance; use
  plain mints (USDC). Token-2022 transfer-hook mints are not supported.
- The market creator is the AMM's liquidity provider: the seed backs winner
  payouts, so if the market resolves with holders on the winning side the seed
  is distributed to them (the creator earns the trading fee in exchange, and
  reclaims the seed only if the winning side has no holders).
- Markets are **over/under** (`>`/`<`) so the YES/NO complement is exact;
  equality markets are intentionally out of scope.
- The AMM is a constant-product market maker with creator-set opening odds; an
  LMSR variant is a documented drop-in.

## Built with

Solana · Anchor · SPL Token (USDC) · TxODDS **TxLINE** on-chain sports oracle
(`txoracle` `validate_stat` Merkle verification).

## License

MIT
