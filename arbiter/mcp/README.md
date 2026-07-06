# @arbiter/mcp

A [Model Context Protocol](https://modelcontextprotocol.io) server that exposes
the Arbiter prediction market to an AI agent as **read-only tools**. An agent can
discover markets, inspect one, quote a trade at the exact on-chain AMM price,
read TxODDS' live odds consensus, and see what the auto-listing factory would
open for a fixture — then reason about it (mispricing, edge, which side to take).

It holds **no signing key**, so it is safe to run anywhere. Executing trades or
settlement stays with the SDK/keeper, where a signer is explicit.

## Tools

| Tool | What it returns |
| --- | --- |
| `arbiter_protocol_info` | Program id, pinned oracle, network, trust model. Call first. |
| `arbiter_list_markets` | Every market: label, status/outcome, YES/NO price (¢), resolve time. |
| `arbiter_get_market` | Full detail for one market (predicate, reserves, prices, funding). |
| `arbiter_quote` | Preview a buy/sell: shares/collateral out, avg price, post-trade spot. |
| `arbiter_fixture_odds` | Live de-margined TxODDS 1X2 + total goals over/under for a fixture. |
| `arbiter_plan_markets` | The markets the factory would list for a fixture, opening odds and all. |

The odds tools use the persisted TxLINE session (`txline-sdk/.devnet-session.json`);
if it is absent they return a clear note and the Solana tools still work.

## Run

```bash
npm install
ARBITER_RPC=<devnet rpc url> npx tsx src/server.ts   # stdio transport
```

## Add to an MCP client (e.g. Claude Desktop)

```jsonc
{
  "mcpServers": {
    "arbiter": {
      "command": "npx",
      "args": ["tsx", "/abs/path/to/arbiter/mcp/src/server.ts"],
      "env": { "ARBITER_RPC": "https://api.devnet.solana.com" }
    }
  }
}
```

Then ask the agent things like *"list the open Arbiter markets and quote buying
$100 of YES on the most liquid one"* or *"read the TxODDS odds for fixture X and
tell me which listed market looks mispriced."*
