# Deployments

## Solana devnet

| | |
| --- | --- |
| **Arbiter program** | [`5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY`](https://explorer.solana.com/address/5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY?cluster=devnet) |
| **TxLINE txoracle** | [`6pW64gN1s2uqjHkn1unFeEjAwJkPGHoppGvS715wyP2J`](https://explorer.solana.com/address/6pW64gN1s2uqjHkn1unFeEjAwJkPGHoppGvS715wyP2J?cluster=devnet) |
| **Deploy tx** | [`3jDwvmKueuuNEWt1gCHRt2SoGwYfGGBh6JLFMvcai4V1ew4fY9ZTfReX96knXb79qCNbZdjRBWvYUsoBiy6boynB`](https://explorer.solana.com/tx/3jDwvmKueuuNEWt1gCHRt2SoGwYfGGBh6JLFMvcai4V1ew4fY9ZTfReX96knXb79qCNbZdjRBWvYUsoBiy6boynB?cluster=devnet) |
| **Upgrade tx** (settle predicate fix) | [`7s4UuU2jDuW4DqLnb78ddLh3s7wLg1ZzQTZprcdgi612fV2jZgSxirNZkikoewzGaaBptPXHUnp9acQ1LWoUDnf`](https://explorer.solana.com/tx/7s4UuU2jDuW4DqLnb78ddLh3s7wLg1ZzQTZprcdgi612fV2jZgSxirNZkikoewzGaaBptPXHUnp9acQ1LWoUDnf?cluster=devnet) |
| **Tests** | 21/21 (`cargo test`) — 9 AMM golden-vector + 12 LiteSVM lifecycle (incl. 3 settle predicate-enforcement via a mock oracle) |

The program is upgradeable; the verifier (`txoracle`) is pinned per-market at
creation so settlement can only CPI into the genuine TxLINE oracle.

## Live markets (demo)

Seeded over/under markets on World Cup fixtures, including a two-stat **total**
market and creator-set opening odds. Demo collateral mint:
[`CNCFHCCX2Vij74z2brGG3Pq4sxGZKRRZ5zVjpPWgfxb6`](https://explorer.solana.com/address/CNCFHCCX2Vij74z2brGG3Pq4sxGZKRRZ5zVjpPWgfxb6?cluster=devnet).

| Market | Address |
| --- | --- |
| Argentina goals Over 1.5 | [`3rqKdN2StEYy1qns2RugQ9yF8jUP6UD3qYH7jpbufamg`](https://explorer.solana.com/address/3rqKdN2StEYy1qns2RugQ9yF8jUP6UD3qYH7jpbufamg?cluster=devnet) |
| Total goals Over 2.5 (P1+P2) | [`H4G7Cm38ooPNr4SfCp36AdxWJP9knZJG8DTWQyShXDSS`](https://explorer.solana.com/address/H4G7Cm38ooPNr4SfCp36AdxWJP9knZJG8DTWQyShXDSS?cluster=devnet) |
| England goals Under 0.5 | [`4QN7jdg1rpdoKDad5kvMZqmcmaw9WancYwUu1QqDdnCt`](https://explorer.solana.com/address/4QN7jdg1rpdoKDad5kvMZqmcmaw9WancYwUu1QqDdnCt?cluster=devnet) |
| Spain corners Over 4.5 (1st half) | [`A4eX2WKytghrs7pA1ePhxaczcmXLswymzMaopALMVjXg`](https://explorer.solana.com/address/A4eX2WKytghrs7pA1ePhxaczcmXLswymzMaopALMVjXg?cluster=devnet) |
| Netherlands corners Over 4.5 | [`DJ8ZTQiLhpu5rGAoRGY5ajYM6qzoEtW1pkCsYD6EUyM1`](https://explorer.solana.com/address/DJ8ZTQiLhpu5rGAoRGY5ajYM6qzoEtW1pkCsYD6EUyM1?cluster=devnet) |
| USA goals Over 0.5 | [`6DXRDnZQqC2VbiUFFdjtooUvJLxzgYzjy7Ab6vPWL1dz`](https://explorer.solana.com/address/6DXRDnZQqC2VbiUFFdjtooUvJLxzgYzjy7Ab6vPWL1dz?cluster=devnet) |
| Portugal goals Under 2.5 | [`A3MgN1TeWt8Zz6AiVRfk3EB2uK1yeo6L8eGMKSuKe6Uc`](https://explorer.solana.com/address/A3MgN1TeWt8Zz6AiVRfk3EB2uK1yeo6L8eGMKSuKe6Uc?cluster=devnet) |

## Auto-listing factory (odds → markets)

Markets are not hand-made. A keeper reads TxODDS' own **de-margined price feed**
(`TXLineStablePriceDemargined`) and lists total goals over/under markets per
fixture, with **opening odds seeded from the book itself** — so the first trade
is priced at the market consensus, not a naive 50/50. Each spec has a
deterministic address, so re-running only fills gaps (idempotent).

This consumes *both* halves of TxODDS' public product: the odds feed seeds the
market, and the same provider's Merkle proof settles it.

Planner: [`sdk/src/factory.ts`](./sdk/src/factory.ts) · keeper:
[`sdk/scripts/factory_run.ts`](./sdk/scripts/factory_run.ts) (`npm run factory`,
`DRY_RUN=1` to preview) · planner check vs. real odds:
[`sdk/scripts/factory_check.ts`](./sdk/scripts/factory_check.ts).

Live run (2026-07-04) — markets auto-listed from the live World Cup book, demo
collateral mint [`8m7LTT5xkgZkH3upiSar8UPBaQ2tqGzUBDGE4U1qGxYU`](https://explorer.solana.com/address/8m7LTT5xkgZkH3upiSar8UPBaQ2tqGzUBDGE4U1qGxYU?cluster=devnet):

| Market (seeded opening odds) | Fixture | Address |
| --- | --- | --- |
| Total goals Over 0.5 · 1st half · YES 65.9¢ | Canada v Morocco | [`HtD88p4nwqxyvm4FzuFYHchxqmi1Z6jGGWvqJVgw1vZt`](https://explorer.solana.com/address/HtD88p4nwqxyvm4FzuFYHchxqmi1Z6jGGWvqJVgw1vZt?cluster=devnet) |
| Total goals Over 1.5 · 1st half · YES 39.5¢ | Paraguay v France | [`DEMyVyP6hkHBcsTtiQ3et3WmrRAJAFD42xRp5vkprHdH`](https://explorer.solana.com/address/DEMyVyP6hkHBcsTtiQ3et3WmrRAJAFD42xRp5vkprHdH?cluster=devnet) |

On-chain the opening odds land exactly: `reserve_no = 2·funding·p/10000` for
seeded probability `p` (65.88% → reserves 545.92 / 1054.08 on 800 funding).

## Live settlement transcript

A **real, on-chain trustless settlement** on devnet — the differentiator, verified
end to end. No operator signed the outcome; settlement is a pure function of a
cryptographic proof.

- **Market** [`C9kqqmNE38biAUgECFHet7dxFH3qCwfeBDThJBh7pBzo`](https://explorer.solana.com/address/C9kqqmNE38biAUgECFHet7dxFH3qCwfeBDThJBh7pBzo?cluster=devnet) — now `status = Resolved, outcome = YES`.
- **Fixture** 18179759 (Mexico v Ecuador, World Cup). Proven stat: Mexico goals = 2
  (full match). Predicate `goals(P1) > 0` → **YES wins**, proven on-chain.
- **Settle tx** [`3iPGKsgjkZwV8fKoH9janjvB32DBi2NeLq1C2ffuxiFRqiYegGLzpt7KjQd8SfyzbFFcQUpoME4BgkedYrxpS1zY`](https://explorer.solana.com/tx/3iPGKsgjkZwV8fKoH9janjvB32DBi2NeLq1C2ffuxiFRqiYegGLzpt7KjQd8SfyzbFFcQUpoME4BgkedYrxpS1zY?cluster=devnet)
  — the Arbiter `settle` CPIs into `txoracle.validate_stat`, which verifies the
  3-stage Merkle proof against the on-chain root and returns `true`. Inner trace:

  ```
  Program 5hpP1…(Arbiter)  invoke [1]  · Instruction: Settle
    Program 6pW64…(txoracle) invoke [2] · Instruction: ValidateStat
    Program return: 6pW64… AQ==            (= true)
    Program 6pW64… success
  Program 5hpP1… success
  ```

- **Create tx** `2RU2Kn3UcH4NVbvHho6V2Ba9a4SZVHKQoESiL5JhSc7DdALwgS4jmFGHo4zRmbQi2CYwdpWU32ZnmgxcduYBw2R8`
  · **Reclaim tx** `5YpbxqzUSwMFY6Mgx7CNag7iFXvVmPKPSTMVkvNd1CUqdyG8Tnb4wJdVyFyvkuEtRftwcbLRQUJwA8Q8VaBPCJPQ`.
- Reproducible end to end: [`sdk/scripts/settle_transcript.ts`](./sdk/scripts/settle_transcript.ts)
  (simulate-driven — picks a proof whose batch timestamp matches the anchored
  `daily_scores_roots` root).

Every market settles by this same CPI; the mechanism is also covered by the
LiteSVM lifecycle tests (`cargo test`).

## Settlement security — the predicate is enforced, and proven

The deployed `validate_stat` returns the predicate result as a **boolean**
(`set_return_data`) and does **not** revert when the predicate is false — only a
forged/unanchored Merkle proof reverts. So a CPI *succeeding* is necessary but
not sufficient: `settle` must read that return value and require `true`, or the
losing side could resolve a market to itself. The program now enforces it
(`get_return_data` → require `[1]`, else `PredicateFailed`).

This is proven on-chain against the **real** oracle on a two-stat total market —
which also demonstrates a total (P1 goals + P2 goals, `Add`) settling end to end:

- **Fixture** 18172280 (Netherlands v Morocco, 1-1 → **total goals = 2**).
- **Market** [`CWBwCCJd6FUo9qjukHkXNtrmMADTfvrvvs2EYbYyXtop`](https://explorer.solana.com/address/CWBwCCJd6FUo9qjukHkXNtrmMADTfvrvvs2EYbYyXtop?cluster=devnet) — "Total goals Over 2.5" (YES = total > 2).
- **settle YES** (predicate `total > 2` is **false** for total = 2) → **rejected on-chain with `PredicateFailed`**. Before the fix this would have succeeded — the losing side forcing its own outcome.
- **settle NO** (`¬P = total < 3` is **true**) → accepted → market `Resolved / NO`.
  Settle tx [`2ehWMmDh5aezjEs61dr6Xd1kAiLxB8ACqaESayTiKUQ36x1BPJYqos1sPVzkHe9h6cnnkxjpDsFJ6VgGWfcCXpEu`](https://explorer.solana.com/tx/2ehWMmDh5aezjEs61dr6Xd1kAiLxB8ACqaESayTiKUQ36x1BPJYqos1sPVzkHe9h6cnnkxjpDsFJ6VgGWfcCXpEu?cluster=devnet)
  · create [`3pxvkMhLPzJdbKdBSHovMkMks8Fxqv5h3PxdrSGRyKAELKmj2QZ814ydmUCE3XokRs1WhGQxqW71LRCd3SArjhNg`](https://explorer.solana.com/tx/3pxvkMhLPzJdbKdBSHovMkMks8Fxqv5h3PxdrSGRyKAELKmj2QZ814ydmUCE3XokRs1WhGQxqW71LRCd3SArjhNg?cluster=devnet).

Reproducible: [`sdk/scripts/verify_settle_security.ts`](./sdk/scripts/verify_settle_security.ts).
The two-stat proof path is also checked read-only (no spend) by
[`txline-sdk/scripts/verify_total.ts`](../txline-sdk/scripts/verify_total.ts).
(Two-stat Merkle verification is compute-heavy — the SDK requests a 400k-CU
budget so total settlements fit past the 200k default.)

The same enforcement is pinned in the **offline test suite**: three LiteSVM
tests drive a mock oracle to return `true` / `false` / nothing and assert
`settle` resolves only on `true`, rejecting the other two with `PredicateFailed`
(`programs/arbiter/tests/lifecycle.rs`).

## Reproduce

```bash
# Build the BPF program (+ the test-only mock oracle) and run the suite (21/21)
cd programs/mock-oracle && cargo build-sbf   # -> target/deploy/mock_oracle.so (tests only)
cd ../arbiter && cargo build-sbf && cargo test
#   -> target/deploy/arbiter.so   (deterministic release build)

# Deploy / upgrade (devnet) — upgrade authority signs:
solana program deploy target/deploy/arbiter.so \
  --program-id 5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY \
  --upgrade-authority ~/.config/solana/id.json --max-sign-attempts 1000
```

Toolchain (pinned): `solana-cli 3.1.x (Agave)`, `anchor-cli 1.0.2`, Rust
`1.95`. The program builds with `cargo build-sbf` (the Anchor `anchor build`
wrapper needs `agave-install`, which requires UAC elevation on the Windows dev
box — `cargo build-sbf` produces the identical `arbiter.so`).

## IDL & verification

- **IDL** is versioned in-repo at [`sdk/src/idl/arbiter.json`](./sdk/src/idl/arbiter.json)
  (and the TS type alongside), consumed directly by the SDK and web app.
- **Publish the IDL on-chain** (so explorers can decode instructions) with one
  command from a non-Windows toolchain or CI:
  `anchor idl init 5hpP1iHgZZBr9vGypSRFCuovXyJnR7MFxvL9LzpamaqY --filepath sdk/src/idl/arbiter.json --provider.cluster devnet`.
  *(On this Windows dev box the Anchor CLI errors `program not found` — the same
  local-toolchain limitation as `anchor build`; the step is unblocked in CI.)*
- **Verifiable build:** the release artifact is a deterministic `cargo build-sbf`
  output. At publication, run
  [`solana-verify`](https://github.com/Ellipsis-Labs/solana-verifiable-build)
  `verify-from-repo` against the public repo to register that the on-chain
  bytecode of `5hpP1…` matches this source.
