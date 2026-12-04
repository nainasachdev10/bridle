# Bridle

### Let a curator run your Uniswap liquidity without handing over the keys.

[![Live site](https://img.shields.io/badge/live-bridle--uhi.vercel.app-1f3ccf)](https://bridle-uhi.vercel.app)
[![Demo video](https://img.shields.io/badge/demo-video-e5432c)](https://drive.google.com/file/d/1wxoRG1d9DyPeYUHyZeaI51bRpsYdval2/view)
![Tests](https://img.shields.io/badge/tests-223%20passing-161616)
![Invariants](https://img.shields.io/badge/invariants-5-161616)
![Coverage](https://img.shields.io/badge/line%20coverage-99%25-161616)
![Network](https://img.shields.io/badge/Unichain%20Sepolia-verified-1f3ccf)
![Uniswap v4](https://img.shields.io/badge/Uniswap-v4%20hook-ff007a)
![Chainlink](https://img.shields.io/badge/Chainlink-ETH%2FUSD-375bd2)

> A fund keeps three jobs apart: **who decides**, **who holds the money**, and **who checks the results**.
> On-chain liquidity managers merged all three into one key.
> **Bridle splits them back apart, inside the pool.**

```mermaid
flowchart LR
    C["Curator<br/><b>decides</b><br/>signs an EIP-712 intent"] -->|intent| H
    D["Depositors"] -->|deposit / withdraw in kind| V["BridleVault<br/><b>holds</b><br/>shares, bond, fee"]
    V <-->|only caller| H["BridleHook<br/><b>checks</b><br/>mandate · oracle band · score"]
    T["Any trader's swap"] -->|beforeSwap runs the queued move| H
    O["Chainlink ETH/USD"] --> H
    H --> P["Uniswap v4 pool"]
```

## The problem

Concentrated liquidity earns more than full-range liquidity, but only if someone keeps the ranges in the right place.
So depositors hand their position to a manager. From that moment one key **decides** what to do, **holds** the money
while doing it, and **reports** how well it went. The depositor can't read the rules, can't check them, and has no
remedy when the manager does badly, except to leave, often after the damage.

## What Bridle does

A curator runs a vault's Uniswap v4 positions, but only inside a **mandate** they signed: how far from the Chainlink
price ranges may sit, how wide they must be, how much may move per epoch, how fast. The hook enforces it, the
vault keeps score, and the curator has money at stake.

| | Today | With Bridle |
|---|---|---|
| **Decides** | Manager can do anything with the position | Only signed intents the hook checks against the mandate |
| **Holds** | Manager's contract, manager's rules | The hook owns the positions; withdrawals never need permission |
| **Checks** | The manager reports their own performance | Every epoch scored on chain against **simply holding** the same tokens |
| **Gets paid** | Fees on any gain, even a recovery | Fee **only above the index high-water mark**, capped at 20% forever |
| **Fails** | Costs the manager nothing | **Bond burned into depositors' shares**, vault stops in safe mode |
| **Disappears** | Funds sit in stale ranges | **Liveness rule** stops the vault and pulls liquidity to idle |
| **Changes the rules** | Whenever they like | Only after a delay you can exit in; protective terms can only tighten |

**Three things nobody asked for, that make it work:** moves run **inside other people's swaps** (no keeper bot),
the curator can be **an AI that cannot break its rules** (Claude proposes, code decides), and every claim is a
**transaction you can click**.

| | |
|---|---|
| Hook permissions | **3** (`beforeInitialize`, `beforeAddLiquidity`, `beforeSwap`) |
| Keeper bot for moves | **None needed**: queued moves ride on traders' swaps; `executeQueued` and `closeEpoch` are open to anyone |
| Tests | **223**, incl. **5 invariants** (4,096 random calls, 0 reverts) and fuzzing against a reference |
| Line coverage | **99%** of `src/` |
| Live vaults | **3** on Unichain Sepolia, with scored track records |
| A move inside a trader's swap | **489,905 gas**, swap and rebalance together |

**Links:** [Live site](https://bridle-uhi.vercel.app) · [Demo video](https://drive.google.com/file/d/1wxoRG1d9DyPeYUHyZeaI51bRpsYdval2/view) ·
[Contracts on Blockscout](#deployed-on-unichain-sepolia) · Built for **UHI11**, the Uniswap Hook Incubator hookathon

**Contents:** [For judges](#for-judges-see-it-work-in-two-minutes) · [Who it's for](#who-its-for) ·
[Prior art](#prior-art-erc-8192) · [How it works](#how-it-works) · [Integrations](#integrations-with-fileline) ·
[Tests](#tests) · [Gas](#gas) · [Deployments](#deployed-on-unichain-sepolia) · [Run it](#run-it) · [Limits](#limits)

## For judges: see it work in two minutes

Everything below is on Unichain Sepolia and can be checked on Blockscout.

1. **Open the [live site](https://bridle-uhi.vercel.app)**, click **Vaults**. Each vault is a dashboard: score against
   holding, every closed epoch, the curator's signed rules, and the current ranges.
2. **Deposit and withdraw yourself** (any wallet on Unichain Sepolia): the card mints free test tokens, deposits,
   and withdraws your exact share. If the pool has drifted from Chainlink, one button moves it back first.
3. **The proof, as transactions:**

| What happened | Transaction |
|---|---|
| A curator's queued move ran **inside an ordinary trader's swap**: the hook's `Rebalanced` event is in the trader's transaction (489,905 gas) | [`0x6b21…1587`](https://unichain-sepolia.blockscout.com/tx/0x6b213111657b2f498caa52b5e61b29d12e2b6af3c37677a2a7e49334ec181587) |
| **Claude, as the Agent vault's curator**, proposed ranges, passed the mandate gate, and its key signed and queued them | [`0x0a35…c942`](https://unichain-sepolia.blockscout.com/tx/0x0a359b1487ca188120116cb394fac2ab26bb92d440ccb7e2415fac463c48c942) |
| Steady's score crossed its high-water mark and the curator was **paid a performance fee only on the new high** | [`0x956c…467c`](https://unichain-sepolia.blockscout.com/tx/0x956c85f74dcd93613e2e5149fe9d48a4e7e4819c24d738f39a5501fb13e2467c) |

4. **Run the checks:** `cd contracts && forge test`: 223 tests, including 5 invariants (4,096 random calls, 0 reverts)
   and fuzzing of the mandate checks against a simple reference implementation ([`MandateLibRef.t.sol`](contracts/test/fuzz/MandateLibRef.t.sol)).

## Who it's for

- **Curators and LP managers** who are good at range management but have no way to prove it. Bridle gives them a
  public, per-epoch track record against holding, and lets them raise capital without asking anyone to trust them.
- **Depositors** who want active liquidity without handing over a key. They can read the rules before depositing,
  see every move checked, and leave at any time, including during a rule change.
- **Agent builders.** An AI curator is the extreme case of "a manager you can't fully trust". Bridle's Agent vault
  shows the pattern: the model proposes, the mandate decides, and a bad answer simply never reaches the pool.
- **Protocols and DAOs** that want to outsource treasury liquidity management under terms they set and can audit.

## Prior art: ERC-8192

ERC-8192 ("Mandate Pattern") gives ERC-4626 vaults a machine-readable mandate for their manager. Bridle takes the
same idea to Uniswap v4 liquidity and makes it enforceable at the pool:

- **Hook-native LP limits.** The mandate is about ranges, not assets: distance from the oracle tick, width, count,
  turnover, cooldown, price band. The hook checks them before liquidity moves (`MandateLib.checkRanges`).
- **Execution inside swaps.** A queued intent can run inside any trader's swap (`beforeSwap`), so curators don't need
  their own keeper. If it can't run, the swap still finishes and the intent stays queued.
- **Scoring against holding.** Not "did NAV go up" but "did LPing beat holding the same tokens", per share, per epoch.
- **Index high-water mark.** The fee is charged on the index, so a curator is never paid twice for the same gain.
- **Bond burn.** The curator posts their own vault shares; a breach burns them in depositors' favour.
- **Exits before amendments.** New terms apply only after a delay, and withdrawals never need permission.

## How it works

```
depositor ──deposit/withdraw──▶ BridleVault (ERC-20 shares, scoring, fee, bond, amendments)
                                     │ only the registered vault may call
curator ──signed intent──▶ BridleHook ◀──────────────┘
          (EIP-712)          │  queueIntent: verify signature, nonce, deadline, mandate
                             │  executeQueued / beforeSwap: band + staleness + cooldown, then move liquidity
                             ▼
                     Uniswap v4 PoolManager (positions and ERC-6909 claims owned by the hook)
                             ▲
                Chainlink ETH/USD (OracleGuard: staleness, decimals, price → sqrtPriceX96 → tick)
```

1. **Deposit.** Both tokens, pro rata to the vault's holdings; no price is used to mint shares. Deposits need the
   pool within the oracle band, take `amount0Max`, `amount1Max` and `minShares`, and refund the rest.
2. **Intent.** The curator signs `RebalanceIntent{poolId, curator, ranges[], nonce, deadline}`. `queueIntent` checks
   the signature (ERC-1271 for contract curators), nonce, deadline and every mandate term against the oracle tick.
3. **Execution.** `executeQueued` (anyone) or `beforeSwap` (inside a trader's swap) re-checks the band, staleness
   and cooldown, removes every position, and adds each range with its weight of the vault's tokens. The hook never
   swaps the vault's tokens.
4. **Epoch close.** Anyone calls `closeEpoch` once an epoch ends. NAV (positions at the oracle price + fees + idle)
   per share is divided by the value of what holding would have left per share: `ratio`. `index *= ratio`.
5. **Fee or breach.** Above the high-water mark the curator is minted `supply·f/(1−f)` shares, held as bond for one
   epoch. Below `HWM × (1 − maxDrawdown)` the posted bond and pending fee bond burn and safe mode turns on for good:
   intents dropped, liquidity pulled to idle, deposits closed, withdrawals still open.

The hook has exactly three permissions: `beforeInitialize` (binds the pool to a registered vault and feed),
`beforeAddLiquidity` (always reverts: only the hook provides liquidity) and `beforeSwap` (tries the queued intent).
No `hookData`, no fee override, zero delta.

## Integrations, with file:line

**Uniswap v4**
- Permissions, exactly three: [`BridleHook.sol:118`](contracts/src/BridleHook.sol#L118); hook address mined with
  v4-periphery `HookMiner` and checked with `Hooks.validateHookPermissions`: [`Deploy.s.sol:91-95`](contracts/script/Deploy.s.sol#L91-L95)
- `beforeInitialize` binds pool → vault + feed: [`BridleHook.sol:199`](contracts/src/BridleHook.sol#L199); registration [`BridleHook.sol:141`](contracts/src/BridleHook.sol#L141)
- `beforeAddLiquidity` blocks outside LPs: [`BridleHook.sol:212`](contracts/src/BridleHook.sol#L212)
- `beforeSwap` runs a queued intent inside a swap, gas-bounded so the swap always finishes: [`BridleHook.sol:223`](contracts/src/BridleHook.sol#L223)
- Liquidity moves through `unlock` → `unlockCallback`, settled with ERC-6909 claims: [`BridleHook.sol:333`](contracts/src/BridleHook.sol#L333), [`_moveLiquidity` `:515`](contracts/src/BridleHook.sol#L515), [`_removeAll` `:539`](contracts/src/BridleHook.sol#L539)
- Built on OpenZeppelin `uniswap-hooks` `BaseHook`; NAV values each position with v4 `SqrtPriceMath` at the oracle price, not the pool price: [`BridleVault.sol:337`](contracts/src/BridleVault.sol#L337)

**Chainlink Data Feeds** (ETH/USD on Unichain Sepolia, `0xd9c93081210dFc33326B2af4C2c11848095E6a9a`)
- `latestRoundData` with staleness, zero/negative and range checks: [`OracleGuard.sol:23-25`](contracts/src/libraries/OracleGuard.sol#L23-L25)
- Answer → `sqrtPriceX96` with feed and token decimals and currency order: [`OracleGuard.sol:32`](contracts/src/libraries/OracleGuard.sol#L32); used by every move, deposit and epoch close via [`BridleHook.sol:192`](contracts/src/BridleHook.sol#L192)
- Band check (pool vs oracle): [`MandateLib.sol:95-100`](contracts/src/libraries/MandateLib.sol#L95-L100)

**EIP-712 / ERC-1271**
- Domain `Bridle`/`1`/chainId/hook; `Range[]` hashed as keccak of concatenated struct hashes: [`IntentVerifier.sol:24`](contracts/src/IntentVerifier.sol#L24); EOA or ERC-1271 via `SignatureChecker`: [`IntentVerifier.sol:42`](contracts/src/IntentVerifier.sol#L42)

**Claude (AI curator)**
- The Agent vault's curator asks Claude (Opus) for ranges with the market facts and mandate, answer forced into a JSON schema: [`agent/agent.ts:53`](agent/agent.ts#L53)
- Claude proposes, code decides: the answer is parsed, shape-checked and run through every mandate check before anything is signed: [`agent/gate.ts:7`](agent/gate.ts#L7), using the same TS port of `MandateLib` as the web console: [`web/lib/precheck.ts:45`](web/lib/precheck.ts#L45)
- Curator keys stay in Foundry keystores, decrypted in memory after a password prompt: [`agent/keys.ts:9`](agent/keys.ts#L9)

Reactive Network: not built (see [Limits](#limits)). `closeEpoch` and `executeQueued` are permissionless, so any keeper works.

## Contracts

| File | What it does |
|---|---|
| [`BridleHook.sol`](contracts/src/BridleHook.sol) | The hook: pool registry, custody of positions and idle claims, intents, execution, safe mode |
| [`BridleVault.sol`](contracts/src/BridleVault.sol) | ERC-20 shares, deposit/withdraw in kind, epoch close, NAV, index, HWM fee, bond, capacity, amendments |
| [`MandateLib.sol`](contracts/src/libraries/MandateLib.sol) | Pure checks: mandate validity, ranges, turnover, cooldown, band, breach |
| [`OracleGuard.sol`](contracts/src/libraries/OracleGuard.sol) | Chainlink reads and price conversion |
| [`IntentVerifier.sol`](contracts/src/IntentVerifier.sol) | EIP-712 intent hashing and verification |
| [`TrackRecord.sol`](contracts/src/TrackRecord.sol) | Per-vault epoch ledger read by the site |
| [`IMandate.sol`](contracts/src/interfaces/IMandate.sol) | Types, events and errors |

Key scoring lines: breach check [`BridleVault.sol:272`](contracts/src/BridleVault.sol#L272), bond burn
[`:278-282`](contracts/src/BridleVault.sol#L278-L282), HWM fee [`:286-296`](contracts/src/BridleVault.sol#L286-L296).

## Tests

```
cd contracts && forge test
```

**223 tests pass** (unit, fuzz, invariant), plus **3 fork tests** against live Unichain Sepolia
(`UNICHAIN_SEPOLIA_RPC=https://sepolia.unichain.org forge test --match-path test/fork/*`).
Every revert and skip path has a unit test, for example: a swap whose intent runs out of gas still finishes and
the intent stays queued ([`Execution.t.sol:433`](contracts/test/unit/Execution.t.sol#L433), `:446`).

**Invariants** ([`BridleInvariants.t.sol`](contracts/test/invariant/BridleInvariants.t.sol)), 64 runs × 64 calls
(4,096 calls each, 0 reverts) over deposit, withdraw, signed rebalance, swap, closeEpoch, warp and moveOracle
(which also arbitrages the pool to the new price); the breach line is set by a real amendment in `setUp`:

1. Share claims equal the hook's holdings, and rounding always favours the vault (`:214`, `:227`)
2. Turnover stays under the cap and every live position satisfies distance, width and count (`:250`)
3. Any holder can always withdraw in kind: curator gone, oracle stale or safe mode (`:263`)
4. Fee minted only above the high-water mark; HWM never falls (`:275`)
5. After a breach, every other holder's claim per share is at least what it was before (`:282`)

**Fuzz** ([`MandateLibRef.t.sol`](contracts/test/fuzz/MandateLibRef.t.sol)): `MandateLib` checked against a simple
reference implementation, 256 runs each, plus "a deposit never pulls more than its max".

**Coverage:** 99.44% of lines in `src/` (`forge coverage --ir-minimum`; the hook needs `via_ir`).

## Gas

Measured on Unichain Sepolia (real transactions or the fork test, cold storage):

| Action | Gas |
|---|---|
| First deposit (dead shares + snapshot) | 460,836 |
| Later deposit | 212,120 |
| `lockBond` | 84,296 |
| `queueIntent` (signature + every mandate check) | 204,570 |
| `executeQueued`, idle → 2 ranges | 458,209 |
| Trader's swap **plus** a 3-range deployment inside `beforeSwap` (fork test) | 576,620 |
| Trader's swap that ran a queued 2-range move inside `beforeSwap` (on chain, `npm run demo trade`) | 489,905 |
| `closeEpoch` with 3 positions (NAV, index, fee/breach) | 427,453 |
| `withdraw` (tests, median / max) | 220,291 / 457,140 |

A plain swap with nothing queued pays one storage read in `beforeSwap` ([`BridleHook.sol:230`](contracts/src/BridleHook.sol#L230)). The hook is 24,087 bytes (limit
24,576). A swap only tries a queued intent with at least 300,000 gas left and keeps 200,000 back, so the swap itself
always finishes.

## Deployed on Unichain Sepolia

| Contract | Address |
|---|---|
| BridleHook | [`0x5a2017AA16Cde9e88f5e8Ed0928FFBcff1eA6880`](https://unichain-sepolia.blockscout.com/address/0x5a2017AA16Cde9e88f5e8Ed0928FFBcff1eA6880) |
| Steady vault (Chainlink, wide ranges) | [`0x38dE68042435098bE0c8296a2F6FC0b3c22F7372`](https://unichain-sepolia.blockscout.com/address/0x38dE68042435098bE0c8296a2F6FC0b3c22F7372) |
| Agent vault (Chainlink, Claude curator) | [`0x5eFD71dB1A7dA5e3314Be8112174a76c26b20495`](https://unichain-sepolia.blockscout.com/address/0x5eFD71dB1A7dA5e3314Be8112174a76c26b20495) |
| Reckless vault (demo feed, 5% breach line) | [`0xd0F560B18D535acc5C3F1ED6620de35eE0D8760F`](https://unichain-sepolia.blockscout.com/address/0xd0F560B18D535acc5C3F1ED6620de35eE0D8760F) |
| tWETH (test token, open faucet) | [`0x01163d86A5A3a818879f116e3cd66d5aff8aC855`](https://unichain-sepolia.blockscout.com/address/0x01163d86A5A3a818879f116e3cd66d5aff8aC855) |
| tUSDC (test token, open faucet) | [`0x518a298ffACd7703c45C397823DDfD4C158ABBEF`](https://unichain-sepolia.blockscout.com/address/0x518a298ffACd7703c45C397823DDfD4C158ABBEF) |
| DemoFeed (owner-set price, **not** Chainlink) | [`0x3353E250A2aF035e4AfC86615186d6CDf9f16E9e`](https://unichain-sepolia.blockscout.com/address/0x3353E250A2aF035e4AfC86615186d6CDf9f16E9e) |

Uses Uniswap v4 PoolManager `0x00b036b58a818b1bc34d502d3fe730db729e62ac` and Chainlink ETH/USD
`0xd9c93081210dFc33326B2af4C2c11848095E6a9a`. Testnet mandates use 5-minute epochs and a 10-minute amendment delay.

**About the scores on the site.** Testnet pools have almost no trading, so ranges earn fees only when someone trades.
`npm run demo trade` sends real round-trip swaps through a pool: Steady's ranges earned those fees, its score went
above holding, and its curator was paid the first performance fee (epoch 2563 on the vault's track record). Vaults
whose pool saw no trades sit slightly below holding, which is the honest result, not a bug.
The Reckless vault prices with a DemoFeed so a price crash can be staged; the other two use the real feed.
**Reckless is now in safe mode, by the liveness rule**: its curator made no move for more than 12 epochs, so the
next epoch close froze the vault and pulled every position back to idle (`BridleVault.sol:306-314`). It takes no
new deposits, and withdrawals still work, as the depositor's withdrawal right after the stop shows. A staged 20% drop
cost Reckless only 1.66% against holding, below its 5% breach line, so the
bond was not burned on chain. The breach path (bond burned into depositors' shares, safe mode, holders' claim per
share rising) is covered by `test/unit/SafeMode.t.sol` and invariant 5.

## Run it

**Contracts**
```
cd contracts
forge build
forge test
```
Deploy: [`script/deploy-unichain-sepolia.sh`](contracts/script/deploy-unichain-sepolia.sh) (Foundry keystore account),
verify: [`script/verify-unichain-sepolia.sh`](contracts/script/verify-unichain-sepolia.sh).

**Web** (static Next.js export, reads the chain directly, no backend, no env vars)
```
cd web
npm install
npm run dev
```

**Agent and demo scenes** (Node 20+, Foundry keystores `bridle-deployer`, `bridle-steady`, `bridle-agent`,
`bridle-reckless`; the agent also needs the `claude` CLI, logged in)
```
cd agent
npm install
npm test                          # gate + keystore self-checks, no network
npm run demo status               # every vault's state, no keys
npm run demo all                  # refresh demo price, realign pools, seed deposits, lock bonds, first moves
npm run agent -- --rounds 8       # Claude curates the Agent vault for 8 epochs and closes every vault's epochs
npm run demo breach               # Reckless: price -20%, epoch closes; breach (bond burns) or safe mode; depositor still exits
```

## Limits

Known and deliberate; more in [`PROGRESS.md`](PROGRESS.md#known-issues).

- **Rebalance sandwich, bounded.** Someone can push the pool price inside the band before an execution; the loss
  is bounded by `oracleBandBps`, which is capped at 5% and can only tighten.
- **Who closes picks the reading.** `closeEpoch` is permissionless, so the first caller after an epoch ends picks the
  exact oracle reading in that window. A keeper (the unbuilt Reactive watcher) would close promptly.
- **No per-depositor fee equalization.** Whoever holds at close shares the fee; with 5-minute epochs this is dust.
- **No L2 sequencer-uptime check** on the Chainlink feed.
- **Safe-mode unwind uses the pool price.** It costs a manipulator the swap, and the vault keeps the fees.
- **Testnet pools drift out of band** because nobody arbitrages them. Anyone can move a pool back to the oracle price
  from the site or with `npm run demo realign`.
- **The agent runs on the curator's machine** (it needs their keystore and Claude login); the site only reads the chain.
- **Reactive watcher not built** (it was first in the cut order). Everything it would do is a permissionless call.

## Credits

- [Uniswap v4](https://github.com/Uniswap/v4-core) core and periphery (`HookMiner`, `PoolSwapTest`, `LiquidityAmounts`, `SqrtPriceMath`, `StateView`)
- [OpenZeppelin uniswap-hooks](https://github.com/OpenZeppelin/uniswap-hooks) `BaseHook`, and OpenZeppelin Contracts (ERC-20, EIP-712, `SignatureChecker`, `ReentrancyGuardTransient`)
- [Chainlink Data Feeds](https://docs.chain.link/data-feeds) `AggregatorV3Interface`
- [Foundry](https://getfoundry.sh), [viem](https://viem.sh), [Next.js](https://nextjs.org), Claude (Anthropic)
- Fonts: Archivo and IBM Plex Mono (SIL Open Font License)
