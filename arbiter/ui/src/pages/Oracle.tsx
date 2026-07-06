import type { ReactNode } from "react";
import { useArbiter } from "../lib/arbiter";
import { truncate, explorer } from "../lib/format";

const PIPELINE: { h: string; p: ReactNode }[] = [
  {
    h: "Match reaches full-time",
    p: (
      <>
        The on-chain market's <code>resolve_time</code> passes. Trading closes; settlement opens to
        anyone.
      </>
    ),
  },
  {
    h: "TxLINE commits the result",
    p: (
      <>
        TxODDS' <code>txoracle</code> publishes a Merkle root of the match's official stats to Solana
        — one root anchoring the whole fixture.
      </>
    ),
  },
  {
    h: "Anyone submits the proof",
    p: (
      <>
        Permissionless: any wallet relays the stat leaf + Merkle path to Arbiter's <code>settle</code>{" "}
        instruction. No privileged role, no signature of authority.
      </>
    ),
  },
  {
    h: "The program verifies on-chain",
    p: (
      <>
        Arbiter CPIs into <code>validate_stat</code>, which recomputes the root and checks the
        predicate. A bad proof or false predicate <code>reverts</code> the transaction.
      </>
    ),
  },
  {
    h: "Market flips RESOLVED ✓",
    p: (
      <>
        On success the outcome is locked and winners redeem the vault pro-rata. Settlement is{" "}
        <code>pure math</code> — instant, deterministic, dispute-free.
      </>
    ),
  },
];

const APPROACHES = [
  { k: "Trusted operator / multisig", v: "A team or council declares the result. You trust them not to err or collude.", bad: true },
  { k: "Optimistic / human oracle", v: "Propose-and-dispute with token votes. Slow, gameable, socially contestable.", bad: true },
  { k: "Price-feed only", v: 'Fine for "BTC > $100k", useless for "did Argentina win".', bad: true },
  { k: "Arbiter · proof-verified", v: "Verifies the data provider's Merkle proof on-chain. No human, no vote, no delay.", bad: false },
];

export function Oracle() {
  const { config } = useArbiter();
  const pid = config.programId.toBase58();
  const oracle = config.oracleProgram.toBase58();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Settlement by <span>proof</span>, not by trust
          </h1>
          <p className="sub">
            Arbiter's markets list themselves and resolve themselves. One keeper reads TxODDS' odds to
            open markets; another submits TxODDS' Merkle proof to settle them. The only thing they trust
            is a cryptographic root the data provider already commits on-chain — resolution is a pure
            function of a proof, not a decision made by anyone.
          </p>
        </div>
      </div>

      <div className="oracle-grid">
        <div>
          <div className="panel panel-pad" style={{ marginBottom: 26 }}>
            <div className="form-sec-title" style={{ marginTop: 0 }}>
              Resolution pipeline
            </div>
            <div className="pipeline">
              {PIPELINE.map((s, i) => (
                <div className="pstep" key={i}>
                  <div className="pnum">{i + 1}</div>
                  <div>
                    <h4>{s.h}</h4>
                    <p>{s.p}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel panel-pad">
            <div className="form-sec-title" style={{ marginTop: 0 }}>
              The verification, on-chain
            </div>
            <div className="code-box">
              <div><span className="c">// Arbiter settle() — a CPI the program cannot fake</span></div>
              <div><span className="g">settle</span>(claimed_outcome, ts, fixture_summary, merkle_proof, stat) {"{"}</div>
              <div>{"  "}require(now &gt;= market.resolve_time);{"          "}<span className="c">// finality gate</span></div>
              <div>{"  "}<span className="a">txoracle::validate_stat</span>(proof, predicate)?;{"  "}<span className="c">// reverts on bad proof</span></div>
              <div>{"  "}market.outcome = claimed_outcome;{"            "}<span className="c">// only reached if TRUE</span></div>
              <div>{"  "}market.status  = <span className="g">Resolved</span>;</div>
              <div>{"}"}</div>
              <div style={{ marginTop: 8 }}>
                <span className="c">// YES uses predicate P; NO uses the exact integer complement ¬P,</span>
              </div>
              <div><span className="c">// so the two sides partition every outcome with no gap.</span></div>
            </div>
          </div>
        </div>

        <div>
          <div className="panel panel-pad" style={{ marginBottom: 26 }}>
            <div className="form-sec-title" style={{ marginTop: 0 }}>
              Deployment
            </div>
            <div className="kv-list">
              <div className="kv">
                <span className="k">Network</span>
                <span className="v">Solana Devnet</span>
              </div>
              <div className="kv">
                <span className="k">Arbiter program</span>
                <span className="v">
                  <a target="_blank" rel="noopener noreferrer" href={explorer(pid)}>
                    {truncate(pid, 6, 6)} ↗
                  </a>
                </span>
              </div>
              <div className="kv">
                <span className="k">TxLINE txoracle</span>
                <span className="v">
                  <a target="_blank" rel="noopener noreferrer" href={explorer(oracle)}>
                    {truncate(oracle, 6, 6)} ↗
                  </a>
                </span>
              </div>
              <div className="kv">
                <span className="k">Verification</span>
                <span className="v">Merkle · keccak256</span>
              </div>
              <div className="kv">
                <span className="k">Trust assumption</span>
                <span className="v">Oracle's on-chain root only</span>
              </div>
            </div>
          </div>

          <div className="panel panel-pad" style={{ marginBottom: 26 }}>
            <div className="form-sec-title" style={{ marginTop: 0 }}>
              Auto-listing factory
            </div>
            <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.7, marginBottom: 12 }}>
              Markets aren't hand-made. A keeper reads TxODDS'{" "}
              <b style={{ color: "var(--ink-2)" }}>de-margined price feed</b> and lists a slate of
              total over/under markets per fixture — with{" "}
              <b style={{ color: "var(--green-2)" }}>opening odds seeded from the book itself</b>, so
              the first trade is priced at the market consensus, not a naive 50/50. Idempotent: each
              spec has a deterministic address, so re-running only fills gaps.
            </p>
            <div className="code-box">
              <div><span className="c">$ npm run factory</span></div>
              <div><span className="g">factory</span> · reading TxODDS de-margined book…</div>
              <div>Canada v Morocco{"  "}→ Total goals <span className="a">Over 0.5</span> (1H) open YES <span className="g">65.9¢</span></div>
              <div>Paraguay v France → Total goals <span className="a">Over 1.5</span> (1H) open YES <span className="g">39.5¢</span></div>
              <div><span className="c">listed 2 markets · seeded from TXLineStablePriceDemargined</span></div>
            </div>
          </div>

          <div className="panel panel-pad" style={{ marginBottom: 26 }}>
            <div className="form-sec-title" style={{ marginTop: 0 }}>
              Settlement keeper
            </div>
            <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.7, marginBottom: 12 }}>
              Settlement is open to <b style={{ color: "var(--ink-2)" }}>anyone</b>, so Arbiter ships a{" "}
              <b style={{ color: "var(--green-2)" }}>SettlementKeeper</b> — a crank that watches every
              open market and submits the proof the moment it's available. Run your own; markets resolve
              hands-off.
            </p>
            <div className="code-box">
              <div><span className="c">$ npm run keeper</span></div>
              <div><span className="g">keeper</span> · watching open markets…</div>
              <div>settled <span className="a">MEX·goals&gt;0</span> → YES (stat=2) <span className="c">3iPG…pS1zY</span></div>
            </div>
          </div>

          <div className="panel panel-pad">
            <div className="form-sec-title" style={{ marginTop: 0 }}>
              Why this beats the alternatives
            </div>
            <div className="kv-list">
              {APPROACHES.map((a) => (
                <div className="kv" key={a.k} style={{ display: "block" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ color: a.bad ? "var(--amber)" : "var(--green)" }}>{a.bad ? "✕" : "✓"}</span>
                    <span className="k" style={{ color: a.bad ? "var(--muted)" : "var(--green-2)", fontWeight: 700 }}>
                      {a.k}
                    </span>
                  </div>
                  <p style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.6, marginTop: 6, marginLeft: 16 }}>{a.v}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
