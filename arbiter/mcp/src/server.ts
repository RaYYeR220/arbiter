#!/usr/bin/env -S npx tsx
/**
 * Arbiter MCP server — exposes the trustless prediction market to an AI agent as
 * a set of read-only tools. An agent can list markets, inspect one, quote a
 * trade at the exact on-chain AMM price, read TxODDS' live odds consensus, and
 * plan the markets the auto-listing factory would open from that book.
 *
 * Read-only by design: it holds NO signing key, so it is safe to run anywhere.
 * (Creating/settling markets is left to the SDK/keeper with an explicit signer.)
 *
 * Run:  ARBITER_RPC=<devnet rpc> npx tsx src/server.ts   (stdio transport)
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { existsSync, readFileSync } from "node:fs";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Wallet } from "@coral-xyz/anchor";
import {
  ArbiterClient, resolveConfig, spotPrices, previewBuy, previewSell,
  planTotalGoalsMarkets, readMatchConsensus, type MarketAccount, type OddsRecord,
} from "@arbiter/sdk";
import {
  TxlineSession, TxlineRestClient, resolveConfig as resolveTxline,
} from "@superteam/txline-sdk";
import { describeMarket, statusOf, outcomeOf } from "./labels.js";

const USDC = 1_000_000;
const RPC = process.env.ARBITER_RPC ?? "https://api.devnet.solana.com";
const connection = new Connection(RPC, "confirmed");
// A throwaway wallet: the provider needs one, but no tool ever signs.
const provider = new AnchorProvider(connection, new Wallet(Keypair.generate()), { commitment: "confirmed" });
const config = resolveConfig("devnet");
const client = new ArbiterClient(provider, config);

const text = (obj: unknown) => ({
  content: [{ type: "text" as const, text: typeof obj === "string" ? obj : JSON.stringify(obj, null, 2) }],
});
const cents = (x: number) => Number((x * 100).toFixed(2));
const spot = (m: MarketAccount) => spotPrices(BigInt(m.reserveYes.toString()), BigInt(m.reserveNo.toString()));

// --- TxLINE (odds) — lazy, optional; only if a session file is present --------
const SESSION_FILE = new URL("../../../txline-sdk/.devnet-session.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
let txRest: TxlineRestClient | null = null;
function txline(): TxlineRestClient | null {
  if (txRest) return txRest;
  if (!existsSync(SESSION_FILE)) return null;
  txRest = new TxlineRestClient(TxlineSession.fromTokens(resolveTxline("devnet"), JSON.parse(readFileSync(SESSION_FILE, "utf8"))));
  return txRest;
}
const arr = (r: any): any[] => (Array.isArray(r) ? r : r?.updates ?? r?.data ?? []);

const server = new McpServer({ name: "arbiter", version: "0.1.0" });

server.registerTool("arbiter_protocol_info", {
  title: "Arbiter protocol info",
  description: "What Arbiter is: program id, pinned oracle, network, and its trustless settlement model. Call this first to understand the other tools.",
  inputSchema: {},
}, async () => text({
  name: "Arbiter",
  network: "solana-devnet",
  program: config.programId.toBase58(),
  oracle: config.oracleProgram.toBase58(),
  markets: "binary over/under on World Cup match stats — single-team, or two-stat totals (P1+P2). Constant-product AMM with creator-set opening odds.",
  settlement: "trustless: settle CPIs txoracle.validate_stat; a forged Merkle proof reverts, and the returned predicate boolean is enforced on-chain (PredicateFailed) so neither a fake proof nor a false claim can resolve a market.",
  tools: ["arbiter_list_markets", "arbiter_get_market", "arbiter_quote", "arbiter_fixture_odds", "arbiter_plan_markets"],
}));

server.registerTool("arbiter_list_markets", {
  title: "List Arbiter markets",
  description: "Every on-chain Arbiter market with a human label, status/outcome, YES/NO spot price in cents, and resolve time.",
  inputSchema: {},
}, async () => {
  const rows = await client.allMarkets();
  const markets = rows.map(({ address, account }) => {
    const sp = spot(account);
    return {
      market: address.toBase58(),
      label: describeMarket(account).label,
      fixtureId: account.fixtureId.toString(),
      status: statusOf(account),
      outcome: outcomeOf(account),
      yesCents: cents(sp.yes),
      noCents: cents(sp.no),
      resolveTime: new Date(Number(account.resolveTime) * 1000).toISOString(),
      feeBps: account.feeBps,
    };
  });
  return text({ count: markets.length, markets });
});

server.registerTool("arbiter_get_market", {
  title: "Get one Arbiter market",
  description: "Full detail for a market by address: predicate, reserves, prices, funding, status/outcome.",
  inputSchema: { market: z.string().describe("Market account address (base58)") },
}, async ({ market }) => {
  const a = await client.fetchMarket(new PublicKey(market));
  const d = describeMarket(a);
  const sp = spot(a);
  return text({
    market, label: d.label, fixtureId: a.fixtureId.toString(),
    predicate: { subject: d.subject, stat: d.stat, side: d.ou, line: d.line, period: d.period, threshold: a.threshold, combined: a.statKey2 != null },
    statKey: a.statKey, statKey2: a.statKey2, combine: a.combine ? Object.keys(a.combine)[0] : null,
    prices: { yesCents: cents(sp.yes), noCents: cents(sp.no) },
    reserves: { yes: a.reserveYes.toString(), no: a.reserveNo.toString() },
    supply: { yes: a.supplyYes.toString(), no: a.supplyNo.toString() },
    collateralTokens: Number(a.collateral) / USDC, feeBps: a.feeBps,
    status: statusOf(a), outcome: outcomeOf(a),
    resolveTime: new Date(Number(a.resolveTime) * 1000).toISOString(),
    oracle: a.oracleProgram.toBase58(),
  });
});

server.registerTool("arbiter_quote", {
  title: "Quote an Arbiter trade",
  description: "Preview a buy or sell at the exact on-chain AMM price: shares/collateral out, average price, and the post-trade spot price. Read-only — does not execute.",
  inputSchema: {
    market: z.string().describe("Market account address (base58)"),
    action: z.enum(["buy", "sell"]),
    side: z.enum(["yes", "no"]),
    amount: z.number().positive().describe("For buy: collateral tokens in. For sell: shares in (whole units)."),
  },
}, async ({ market, action, side, amount }) => {
  const a = await client.fetchMarket(new PublicKey(market));
  const ry = BigInt(a.reserveYes.toString()), rn = BigInt(a.reserveNo.toString());
  const base = BigInt(Math.round(amount * USDC));
  if (action === "buy") {
    const q = previewBuy(base, side, ry, rn, a.feeBps);
    if (!q) return text("quote unavailable (degenerate input)");
    return text({ action, side, collateralIn: amount, sharesOut: Number(q.out) / USDC, avgPriceCents: cents(q.avgPrice), spotAfterCents: cents(q.spotAfter), feeTokens: Number(q.fee) / USDC });
  }
  const q = previewSell(base, side, ry, rn, a.feeBps);
  if (!q) return text("quote unavailable (degenerate input)");
  return text({ action, side, sharesIn: amount, collateralOut: Number(q.out) / USDC, avgPriceCents: cents(q.avgPrice), spotAfterCents: cents(q.spotAfter), feeTokens: Number(q.fee) / USDC });
});

server.registerTool("arbiter_fixture_odds", {
  title: "TxODDS odds for a fixture",
  description: "The live de-margined TxODDS consensus for a World Cup fixture: 1X2 (home/draw/away) implied probabilities and the total goals over/under book.",
  inputSchema: { fixtureId: z.string().describe("TxLINE fixture id") },
}, async ({ fixtureId }) => {
  const rest = txline();
  if (!rest) return text("Odds require a TxLINE session (txline-sdk/.devnet-session.json not found).");
  const fx = Number(fixtureId);
  const odds = arr(await rest.oddsSnapshot(fx)) as OddsRecord[];
  if (!odds.length) return text({ fixtureId, book: "empty (no live odds for this fixture right now)" });
  const c = readMatchConsensus(odds);
  const overUnder = odds
    .filter((o) => o.SuperOddsType === "OVERUNDER_PARTICIPANT_GOALS")
    .map((o) => {
      const i = (o.PriceNames ?? []).indexOf("over");
      const px = o.Prices?.[i];
      return { period: o.MarketPeriod ?? "FT", line: o.MarketParameters, overImpliedPct: px ? Number((100000 / px).toFixed(1)) : null };
    });
  return text({
    fixtureId,
    bookmaker: odds[0].Bookmaker ?? "TxODDS",
    consensus1x2: c ? { homePct: c.homeBps / 100, drawPct: c.drawBps / 100, awayPct: c.awayBps / 100 } : null,
    totalGoalsOverUnder: overUnder,
  });
});

server.registerTool("arbiter_plan_markets", {
  title: "Plan factory markets for a fixture",
  description: "What the auto-listing factory would open for a fixture: total goals over/under markets with opening odds seeded from the live TxODDS book.",
  inputSchema: { fixtureId: z.string().describe("TxLINE fixture id") },
}, async ({ fixtureId }) => {
  const rest = txline();
  if (!rest) return text("Planning requires a TxLINE session (txline-sdk/.devnet-session.json not found).");
  const fx = Number(fixtureId);
  const fixtures = await rest.fixturesSnapshot();
  const meta = fixtures.find((f: any) => f.FixtureId === fx);
  const odds = arr(await rest.oddsSnapshot(fx)) as OddsRecord[];
  const plans = planTotalGoalsMarkets(
    { fixtureId: fx, startTimeMs: meta?.StartTime ?? 0 },
    odds,
    { feeBps: 100, fundingWhole: 800, maxPerFixture: 3, requireFutureKickoff: false },
  );
  return text({
    fixtureId,
    matchup: meta ? `${meta.Participant1} v ${meta.Participant2}` : "unknown fixture",
    planned: plans.map((p) => ({ label: p.label, openingYesCents: Number((p.openingYesBps / 100).toFixed(1)), source: p.source })),
  });
});

await server.connect(new StdioServerTransport());
