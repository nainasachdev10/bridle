"use client";

import { useCallback, useEffect, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { client, EXPLORER, tokenAbi, TUSDC, TWETH, vaultAbi, WETH_IS_TOKEN0 } from "@/lib/chain";
import { faucet as mint, realign } from "@/lib/actions";
import { sharesUsd, usd } from "@/lib/format";
import { inBand, type VaultDetail } from "@/lib/read";
import { connect, lastTx, reason, send, simulate, useWallet, walletClient } from "@/lib/wallet";

const pct99 = (v: bigint) => (v * 99n) / 100n; // 1% slippage room between the simulation and the block

type Balances = { weth: bigint; usdc: bigint; shares: bigint; gas: bigint };

const FAUCETS = "https://docs.unichain.org/docs/tools/faucets";
type Msg = { ok: boolean; text: string; tx?: string | null };

/** A depositor's whole path in one card: connect, get test tokens, deposit, see the position, withdraw. */
export function Act({ vault, d, fee, tickSpacing, onDone }: {
  vault: `0x${string}`;
  d: VaultDetail;
  fee: number;
  tickSpacing: number;
  onDone: () => void;
}) {
  const { account, wrongChain } = useWallet();
  const [tab, setTab] = useState<"deposit" | "withdraw">("deposit");
  const [bal, setBal] = useState<Balances | null>(null);
  const [eth, setEth] = useState("0.1");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);

  const load = useCallback(async () => {
    if (!account) return setBal(null);
    const gas = await client.getBalance({ address: account });
    const [weth, usdc, shares] = await client.multicall({
      allowFailure: false,
      contracts: [
        { address: TWETH, abi: tokenAbi, functionName: "balanceOf", args: [account] },
        { address: TUSDC, abi: tokenAbi, functionName: "balanceOf", args: [account] },
        { address: vault, abi: vaultAbi, functionName: "balanceOf", args: [account] },
      ],
    });
    setBal({ weth, usdc, shares, gas });
  }, [account, vault]);
  useEffect(() => void load().catch(() => {}), [load, d]);

  const run = (first: string, steps: () => Promise<string>) => async () => {
    setMsg(null);
    setBusy(first);
    try {
      const text = await steps();
      setMsg({ ok: true, text, tx: lastTx() });
      await load();
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: reason(e) });
    } finally {
      setBusy(null);
    }
  };

  // the first deposit sets the ratio and is taken exactly; later ones refund what doesn't fit, so allow 2% extra USDC
  const first = d.totalSupply === 0n;
  const wethIn = (() => {
    try {
      return parseUnits(eth || "0", 18);
    } catch {
      return 0n;
    }
  })();
  const usdcIn = parseUnits(((Number(eth) || 0) * d.poolUsd * (first ? 1 : 1.02)).toFixed(6), 6);
  const empty = bal !== null && bal.weth === 0n && bal.usdc === 0n;
  const short = bal !== null && (bal.weth < wethIn || bal.usdc < usdcIn);
  const bandOk = inBand(d);
  const blocked = d.safeMode
    ? "This vault has stopped, so it takes no new deposits. Withdrawals still work."
    : d.oracleUsd === null
      ? "Deposits are paused: the Chainlink price is stale. Withdrawals still work."
      : null;

  const approve = async (token: `0x${string}`, amount: bigint, label: string) => {
    const allowed = await client.readContract({ address: token, abi: tokenAbi, functionName: "allowance", args: [account!, vault] });
    if (allowed >= amount) return;
    setBusy(`Approving ${label}…`);
    await send({ address: token, abi: tokenAbi, functionName: "approve", args: [vault, amount] });
  };

  const faucet = run("Minting…", async () => {
    await mint(account!, setBusy);
    return "You received 1 tWETH and 3,000 tUSDC.";
  });
  const fix = run("Moving the pool…", async () => {
    await realign(account!, d, fee, tickSpacing, setBusy);
    return "The pool is back at the oracle price. You can deposit now.";
  });
  const deposit = run("Checking…", async () => {
    await approve(TWETH, wethIn, "tWETH");
    await approve(TUSDC, usdcIn, "tUSDC");
    const [a0, a1] = WETH_IS_TOKEN0 ? [wethIn, usdcIn] : [usdcIn, wethIn];
    setBusy("Depositing…");
    const [expected] = (await simulate({ address: vault, abi: vaultAbi, functionName: "deposit", args: [a0, a1, 0n, account!] })) as bigint[];
    const [, p0, p1] = (await send({ address: vault, abi: vaultAbi, functionName: "deposit", args: [a0, a1, pct99(expected), account!] })) as bigint[];
    const [w, u] = WETH_IS_TOKEN0 ? [p0, p1] : [p1, p0];
    return `Deposited ${Number(formatUnits(w, 18)).toFixed(4)} tWETH and ${Number(formatUnits(u, 6)).toFixed(2)} tUSDC. Anything that didn't fit the vault's ratio was refunded.`;
  });
  const withdraw = (pct: bigint) =>
    run("Withdrawing…", async () => {
      const s = (bal!.shares * pct) / 100n;
      const [e0, e1] = (await simulate({ address: vault, abi: vaultAbi, functionName: "withdraw", args: [s, 0n, 0n, account!] })) as bigint[];
      const [p0, p1] = (await send({ address: vault, abi: vaultAbi, functionName: "withdraw", args: [s, pct99(e0), pct99(e1), account!] })) as bigint[];
      const [w, u] = WETH_IS_TOKEN0 ? [p0, p1] : [p1, p0];
      return `Withdrew ${Number(formatUnits(w, 18)).toFixed(4)} tWETH and ${Number(formatUnits(u, 6)).toFixed(2)} tUSDC.`;
    });

  const note = msg && (
    <p className={msg.ok ? "note good" : "note bad"} role="status">
      {msg.text}
      {msg.tx && <> <a href={`${EXPLORER}/tx/${msg.tx}`} target="_blank" rel="noreferrer">View transaction ↗</a></>}
    </p>
  );

  if (!account)
    return (
      <div className="card act">
        <h3 className="display">Try it with test tokens</h3>
        <ol className="flow">
          <li className="now">Connect a wallet on Unichain Sepolia</li>
          <li>Get free test tokens (one click)</li>
          <li>Deposit, watch it get scored, withdraw any time</li>
        </ol>
        <button className="btn" onClick={() => connect().catch((e) => setMsg({ ok: false, text: reason(e) }))}>Connect wallet</button>
        {note}
      </div>
    );

  if (wrongChain)
    return (
      <div className="card act">
        <h3 className="display">One more step</h3>
        <p className="muted">Your wallet is on another network. Bridle runs on Unichain Sepolia (testnet).</p>
        <button className="btn" onClick={() => walletClient().catch((e) => setMsg({ ok: false, text: reason(e) }))}>Switch to Unichain Sepolia</button>
        {note}
      </div>
    );

  const mine = bal ? sharesUsd(bal.shares, d.records) : null;
  const pctOfVault = bal && d.totalSupply > 0n ? Number((bal.shares * 10_000n) / d.totalSupply) / 100 : 0;

  return (
    <div className="card act">
      <div className="position">
        <span className="label">Your position</span>
        <strong className="display">{bal === null ? "…" : bal.shares === 0n ? "$0" : mine === null ? "Deposited" : `≈ ${usd(Math.round(mine * 100) / 100)}`}</strong>
        <span className="muted small">
          {bal && bal.shares > 0n ? `${pctOfVault < 0.01 ? "<0.01" : pctOfVault}% of the vault` : "Nothing deposited yet"}
          {" · "}
          {bal ? `${Number(formatUnits(bal.weth, 18)).toFixed(3)} tWETH, ${Number(formatUnits(bal.usdc, 6)).toLocaleString("en-US", { maximumFractionDigits: 0 })} tUSDC in wallet` : ""}
        </span>
      </div>

      <div className="tabs" role="tablist" aria-label="Deposit or withdraw">
        {(["deposit", "withdraw"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : undefined} onClick={() => (setTab(t), setMsg(null))}>
            {t === "deposit" ? "Deposit" : "Withdraw"}
          </button>
        ))}
      </div>

      {bal?.gas === 0n ? (
        <>
          <p className="note">
            Your wallet has no Unichain Sepolia ETH, which every transaction needs for gas (a fraction of a cent, free from a faucet).
          </p>
          <div className="actions">
            <a className="btn" href={FAUCETS} target="_blank" rel="noreferrer">Get testnet ETH ↗</a>
            <button className="btn btn-line" onClick={() => void load()}>I have it now</button>
          </div>
        </>
      ) : tab === "deposit" ? (
        blocked ? (
          <p className="note">{blocked}</p>
        ) : empty ? (
          <>
            <p className="muted">Start with free test tokens: 1 tWETH and 3,000 tUSDC, minted straight to your wallet.</p>
            <button className="btn" disabled={!!busy} onClick={faucet}>{busy ?? "Get test tokens"}</button>
          </>
        ) : !bandOk ? (
          <>
            <p className="note">
              The pool price ({usd(Math.round(d.poolUsd))}) has drifted from Chainlink ({usd(Math.round(d.oracleUsd!))}), so
              deposits pause: nobody can sell you a fake price. On a testnet nobody arbitrages it back, so you can, in one swap.
            </p>
            <button className="btn" disabled={!!busy} onClick={fix}>{busy ?? "Move the pool to the Chainlink price"}</button>
          </>
        ) : (
          <>
            <label className="field">
              <span className="label">You put in</span>
              <span className="input"><input inputMode="decimal" value={eth} onChange={(e) => setEth(e.target.value.replace(",", "."))} aria-label="tWETH amount" /><b>tWETH</b></span>
            </label>
            <p className="muted small">
              plus about <strong>{Number(formatUnits(usdcIn, 6)).toLocaleString("en-US", { maximumFractionDigits: 2 })} tUSDC</strong> at the pool price.{" "}
              {first ? "This first deposit sets the vault's ratio." : "Whatever doesn't fit the vault's ratio comes straight back."}
            </p>
            <div className="actions">
              <button className="btn" disabled={!!busy || short || wethIn === 0n} onClick={deposit}>{busy ?? "Deposit"}</button>
              <button className="btn btn-line" disabled={!!busy} onClick={faucet}>Get more test tokens</button>
            </div>
            {short && <p className="note">Not enough test tokens for this amount. Get more, or put in less.</p>}
          </>
        )
      ) : (
        <>
          <p className="muted small">You get your exact share of every position and idle balance, in both tokens. No fee, no lockup, and it works in any state.</p>
          <div className="actions">
            {[25n, 50n, 100n].map((p) => (
              <button key={String(p)} className={p === 100n ? "btn" : "btn btn-line"} disabled={!!busy || !bal || bal.shares === 0n} onClick={withdraw(p)}>
                {p === 100n ? "Withdraw all" : `${p}%`}
              </button>
            ))}
          </div>
          {busy && <p className="note">{busy}</p>}
          {bal?.shares === 0n && <p className="note">You don't hold shares in this vault yet.</p>}
        </>
      )}
      {note}
    </div>
  );
}
