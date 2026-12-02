/**
 * The Agent vault's curator: Claude proposes ranges, gate.ts checks them against the mandate, and only a passing
 * answer is signed (EIP-712, keystore bridle-agent) and queued. Also does the vault's chores: closes a finished
 * epoch and moves the pool back to the oracle price when it drifts out of the band.
 *   npm run agent            one round
 *   npm run agent -- --rounds 8  8 rounds, one per epoch, then stop (also closes the other vaults' epochs)
 *   npm run agent -- --loop  one round per epoch until Ctrl-C
 */
import { execFileSync } from "node:child_process";
import { vaultAbi, VAULTS, WETH_IS_TOKEN0 } from "../web/lib/chain.ts";
import { gate } from "./gate.ts";
import { queueAndExecute, realign, send, state, vault } from "./chain.ts";
import { unlock } from "./keys.ts";

const AGENT = vault("Agent");
const MODEL = "opus"; // Claude Code alias for the latest Opus
const usdAt = (tick: number) => Math.round(WETH_IS_TOKEN0 ? 1.0001 ** tick * 1e12 : 1e12 / 1.0001 ** tick);

const SYSTEM = `You are the curator of a Uniswap v4 liquidity vault (tWETH/tUSDC). Each epoch your positions are scored
against simply holding the tokens the vault started the epoch with, valued at the oracle price. Concentrated ranges
earn more fees while the price stays inside them but lose more against holding when it leaves them; wide ranges
lose less. Propose the ranges for the next epoch.

Hard rules (a move that breaks one is rejected and nothing happens):
- 1 to maxRanges ranges, no duplicates; weights are basis points summing to exactly 10000, none zero
- tickLower < tickUpper, both multiples of tickSpacing, both inside the allowed tick window given
- each range at least minWidthTicks wide
- turnover (half the sum of weight changes against the current ranges) counts against the epoch's limit

Changing nothing is fine and costs nothing: return the current ranges if they still fit the market.
"why" is one plain sentence a depositor would understand.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["ranges", "why"],
  properties: {
    ranges: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["tickLower", "tickUpper", "weightBps"],
        properties: { tickLower: { type: "integer" }, tickUpper: { type: "integer" }, weightBps: { type: "integer" } },
      },
    },
    why: { type: "string" },
  },
};

/** One headless Claude Code call (`claude -p`): runs on the user's Claude login, no API key. No tools, no plugins,
 * no MCP servers, only our system prompt; the answer is forced into SCHEMA. */
function ask(facts: object): string {
  const out = execFileSync(
    "claude",
    ["-p", "--model", MODEL, "--system-prompt", SYSTEM, "--tools", "", "--strict-mcp-config", "--setting-sources", "",
      "--disable-slash-commands", "--output-format", "json", "--json-schema", JSON.stringify(SCHEMA)],
    { input: JSON.stringify(facts, null, 2), encoding: "utf8", timeout: 300_000 },
  );
  const res = JSON.parse(out);
  if (res.is_error) throw new Error(`Claude: ${res.result}`);
  return JSON.stringify(res.structured_output);
}

const log = (s: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${s}`);

/** closeEpoch is permissionless: score the other vaults' finished epochs too, so one command builds every track record. */
async function closeOthers(curator: Awaited<ReturnType<typeof unlock>>) {
  for (const v of VAULTS.filter((v) => v.address !== AGENT.address)) {
    if (!(await state(v)).closable) continue;
    await send(curator, { address: v.address, abi: vaultAbi, functionName: "closeEpoch", args: [] })
      .then(() => log(`${v.label}: epoch closed.`))
      .catch((e) => log(`${v.label}: could not close (${e instanceof Error ? e.message.split("\n")[0] : e}).`));
  }
}

async function round() {
  const curator = await unlock("bridle-agent");
  await closeOthers(curator);
  let { d, live, nonce, closable } = await state(AGENT);
  if (d.safeMode) return log("Safe mode: the vault has stopped, so the agent does nothing.");
  if (closable) {
    log("The epoch is over: closing it.");
    await send(curator, { address: AGENT.address, abi: vaultAbi, functionName: "closeEpoch", args: [] });
    ({ d, live, nonce } = await state(AGENT));
  }
  if (live.oracleTick === null) return log("The oracle price is stale: waiting.");
  if (!live.bandOk) {
    log(`Pool $${d.poolUsd.toFixed(0)} is outside the band of oracle $${d.oracleUsd!.toFixed(0)}: moving it back.`);
    await realign(curator, AGENT, d);
    ({ d, live, nonce } = await state(AGENT));
  }
  if (!d.isActive) return log("The curator's bond isn't locked yet (npm run demo seed).");
  const readyAt = live.lastRebalanceAt + d.mandate.cooldown;
  if (live.lastRebalanceAt > 0 && live.now < readyAt) return log(`Cooldown: next move possible in ${readyAt - live.now} s.`);

  const m = d.mandate;
  const t = live.oracleTick!;
  const s = AGENT.tickSpacing;
  const facts = {
    oracle: { usdPerEth: Math.round(d.oracleUsd!), tick: t },
    tickToUsd: WETH_IS_TOKEN0 ? "usd = 1.0001^tick * 1e12" : "usd = 1e12 / 1.0001^tick",
    allowedTickWindow: [Math.ceil((t - m.maxOracleDistanceTicks) / s) * s, Math.floor((t + m.maxOracleDistanceTicks) / s) * s],
    tickSpacing: s,
    mandate: { maxRanges: m.maxRanges, minWidthTicks: m.minWidthTicks, maxTurnoverBpsPerEpoch: m.maxTurnoverBpsPerEpoch, epochSeconds: m.epochLength },
    turnoverUsedThisEpochBps: live.epochTurnoverSoFar,
    currentRanges: live.current.map((r) => ({ ...r, usd: [usdAt(r.tickLower), usdAt(r.tickUpper)].sort((a, b) => a - b) })),
    lastEpochs: d.records.slice(-5).map((r) => ({ vsHold: Number(r.ratio) / 1e18, index: Number(r.index) / 1e18 })),
  };
  log(`Asking ${MODEL} (oracle $${facts.oracle.usdPerEth}, ${live.current.length} live ranges)…`);
  const decision = gate(ask(facts), m, live);
  log(decision.why);
  if (!decision.act) return;
  await queueAndExecute(curator, d, nonce, decision.ranges);
  log(`Moved to ${decision.ranges.map((r) => `$${usdAt(r.tickLower)}–$${usdAt(r.tickUpper)} (${r.weightBps / 100}%)`).join(", ")}.`);
}

const arg = process.argv.indexOf("--rounds");
const rounds = process.argv.includes("--loop") ? Infinity : arg > 0 ? Number(process.argv[arg + 1]) : 1;
const EPOCH_MS = 5 * 60_000; // the testnet mandates use 5-minute epochs (Deploy.s.sol)
for (let i = 1; i <= rounds; i++) {
  if (rounds > 1) log(`Round ${i}${rounds === Infinity ? "" : ` of ${rounds}`}`);
  await round().catch((e) => log(e instanceof Error ? e.message : String(e)));
  if (i < rounds) await new Promise((r) => setTimeout(r, EPOCH_MS));
}
process.exit(0);
