# txline-sdk

Shared TypeScript core for the TxODDS × Solana **World Cup** hackathon. Wraps the
TxLINE / `txoracle` football data feed and its on-chain Merkle verification so both
hackathon entries integrate the live feed through one correct, typed, tested layer.

> Built once in the settlement (Track 1) repo and **copy-vendored** into the agent
> (Track 2) repo. It contains **no** settlement program and **no** UI — those are
> per-project. See `../docs/superpowers/specs/2026-06-29-txline-sdk-design.md`.

## What it does

| Module | Purpose |
| --- | --- |
| `config` | Per-network (`devnet` default / `mainnet`) API base URL, `txoracle` program id, mints. |
| `onchain` | Vendored `txoracle` IDL + types, PDA derivation, soccer/football stat-key & phase encodings. |
| `auth` | `guest → on-chain subscribe (free tier) → activate` flow; `TxlineSession` with JWT refresh. |
| `rest` | Dual-header (`Bearer` + `X-Api-Token`) client for fixtures/odds/scores; guest-only free odds. |
| `stream` | Dependency-free SSE parser + typed `streamOdds`/`streamScores` async iterables (reconnect/abort). |
| `verify` | Fetch 3-stage Merkle proofs, build `validateStat` args/predicates, run the on-chain view / build a CPI ix. |

## Trust model (read this)

The deployed public `txoracle` program ships **verification primitives only**
(`validate_stat` / `validate_odds` / `validate_fixture`). The **on-chain program is the
source of truth** for proof validation — `runValidateStatView` is the trustless check a
settlement layer should gate on. `verify/local.ts` (off-chain Merkle re-verify) is
**experimental and intentionally disabled**: TxLINE's exact leaf/node hash scheme is not
documented, so it must not be relied on for settlement until confirmed against the program.

## Install & verify

```bash
npm install
npm run typecheck
npm test          # unit tests (no network, no wallet)
```

## Integration scripts (manual)

> **No wallet-less data path.** On the current deployment every data endpoint
> requires an activated `X-Api-Token`, so reading fixtures/odds/scores needs a
> funded wallet (devnet SOL from a faucet) to `subscribe` + `activate`. The
> free tier costs no TxL, but still requires the on-chain subscribe tx.

```bash
# No wallet — proves guest-session auth against the live API
TXLINE_NETWORK=mainnet npx tsx scripts/auth_check.ts

# Funded wallet — full session + snapshots
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
ANCHOR_WALLET=~/.config/solana/id.json \
npx tsx scripts/session_snapshot.ts

# Funded wallet — trustless on-chain stat validation
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
ANCHOR_WALLET=~/.config/solana/id.json \
npx tsx scripts/validate_stat.ts <fixtureId> <seq> <statKey> [statKey2]
```

## Usage

```ts
import {
  resolveConfig, getTxoracleProgram, TxlineSession, TxlineRestClient,
  fetchStatValidation, buildValidateStatInputs, runValidateStatView,
  soccerStatKey, SoccerStat, SoccerStatPeriod, gt,
} from "@superteam/txline-sdk";

const config = resolveConfig("devnet");
const program = getTxoracleProgram(config, provider);          // provider: AnchorProvider
const session = await TxlineSession.create({ config, program, payer });
const client = new TxlineRestClient(session);

// "Participant 1 scored > 1 goal in the first half"
const statKey = soccerStatKey(SoccerStat.P1Goals, SoccerStatPeriod.FirstHalf);
const proof = await fetchStatValidation(client, { fixtureId, seq, statKey });
const ok = await runValidateStatView(program, config, buildValidateStatInputs(proof), gt(1));
```

## Vendoring into the agent repo

Copy the whole `txline-sdk/` folder, run `npm install` there (or add the deps), and import
from `./txline-sdk/src`. Keep the two products decoupled beyond this SDK.

## Source

Generated from the live docs (`txline-docs.txodds.com`, OpenAPI at
`txline.txodds.com/docs/docs.yaml`) and the public reference repo
`github.com/txodds/tx-on-chain`. Vendored references live in `docs/`.
