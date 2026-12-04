"use client";

import Link from "next/link";
import { Bars, BluePanel, HeroArt } from "@/components/Art";
import { LineChart } from "@/components/LineChart";
import { Stat } from "@/components/ui";
import { useVaultRows, VaultCards, VaultTable } from "@/components/Vaults";
import { VAULTS } from "@/lib/chain";
import { vsHold } from "@/lib/format";
import { indexSeries } from "@/lib/read";


const COLORS = ["var(--cobalt)", "var(--ink)", "var(--ink-50)"];

const STEPS = [
  ["Deposit two tokens", "Add both tokens of the pair in the vault's ratio and get vault shares back. Deposits pause whenever the pool and Chainlink disagree, so nobody can sell you a fake price."],
  ["The curator moves it, inside the rules", "Every rebalance is an intent the curator signs. The hook checks it against their mandate (range width, distance from the oracle, turnover) before it can touch a cent."],
  ["Every epoch is scored against holding", "Each epoch the vault is valued at the Chainlink price and compared with simply holding the same tokens. The fee is only paid on new highs."],
  ["Fall too far and the bond burns", "If the score drops past the breach line, the curator's bond is burned in your favour and the vault stops moving. Your exit never closes."],
];

export default function Home() {
  const { rows, error } = useVaultRows();
  const epochs = rows?.reduce((n, r) => n + r.recordCount, 0);
  const best = rows?.find((r) => r.recordCount > 0);

  return (
    <>
      <div className="wrap">
        <div className="hero screen">
          <div className="hero-copy">
            <span className="label">A Uniswap v4 hook · Unichain</span>
            <h1 className="display">Liquidity, on a short rein</h1>
            <p className="lede">
              Let a curator run your Uniswap liquidity without handing over the keys. They can only move it inside rules
              they signed, they're scored against simply holding, and their bond burns if they fall too far behind.
            </p>
            <div className="actions">
              <Link className="btn" href="/vaults">Browse the vaults</Link>
              <a className="link-hatch" href="#how">How it works</a>
            </div>
          </div>
          <div className="hero-art">
            <HeroArt count={String(VAULTS.length)} caption="curators on the rein" />
          </div>
        </div>

        <section className="section screen" id="scoring">
          <div className="section-head">
            <h2 className="display">Every curator, read as one line</h2>
            <p className="lede">
              Each line is a vault's score against holding the same tokens. Above 0% the curator is adding value;
              below it, holding would have done better. The scores are before the curator's fee.
            </p>
          </div>
          <div className="split">
            <div className="card">
              <div className="card-head">
                <h3 className="display">Score against holding</h3>
                <span className="chip chip-live">Live</span>
              </div>
              <LineChart
                series={(rows ?? VAULTS.map((v) => ({ ...v, records: [] }))).map((r, i) => ({
                  label: r.label,
                  color: COLORS[VAULTS.findIndex((v) => v.address === r.address)] ?? COLORS[i],
                  values: indexSeries(r.records),
                  dashed: r.label === "Reckless",
                }))}
                empty="The lines start when the first epoch closes. Each vault is scored every 5 minutes once it holds deposits."
              />
            </div>
            <div className="stats">
              <Stat num={rows ? String(rows.length) : "…"} text="vaults live on Unichain Sepolia" />
              <Stat num={epochs === undefined ? "…" : String(epochs)} unit="epochs" text="closed and scored against holding" />
              <Stat num={best ? vsHold(best.index) : "–"} text={best ? `best score so far, by ${best.label}` : "best score so far: nothing scored yet"} />
              <Stat num={rows ? String(rows.filter((r) => r.safeMode).length) : "…"} text="vaults stopped in safe mode" />
            </div>
          </div>
        </section>


        <section className="section screen" id="vaults">
          <div className="section-head">
            <h2 className="display">Pick a curator, then follow their line</h2>
            <p className="lede">Each vault is one Uniswap pool run by one curator under signed rules. Pick a row to deposit test tokens and watch it get scored.</p>
          </div>
          <VaultTable rows={rows} error={error} />
        </section>

      </div>

      <section className="section screen" id="how">
        <div className="wrap split-art">
          <BluePanel />
          <div>
            <div className="section-head" style={{ marginBottom: "var(--s6)" }}>
              <h2 className="display">A curator who can't break the rules</h2>
              <p className="lede">Bridle sits inside the pool as a Uniswap v4 hook, so the rules aren't a promise: they're checked on every move.</p>
            </div>
            <ol className="steps">
              {STEPS.map(([title, text], i) => (
                <li key={title}>
                  <span className="n">0{i + 1}</span>
                  <div>
                    <h3 className="display">{title}</h3>
                    <p>{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <div className="wrap">
        <section className="section screen" id="filed">
          <div className="section-head">
            <h2 className="display">Vaults, filed by temperament</h2>
            <p className="lede">The strip on each vault tells you its character before you read a word: stripes for calm, hatching for automated, rings for the demo.</p>
          </div>
          <VaultCards rows={rows} />
        </section>
      </div>

      <div className="wrap">
        <section className="band screen">
          <div>
            <div className="section-head">
              <h2 className="display">Your exit never closes</h2>
              <p className="lede">
                Withdraw your exact share of every position at any time: no lockup, no exit fee, no permission. It works
                even if the curator walks away or the price feed goes quiet.
              </p>
            </div>
            <div className="actions">
              <Link className="btn" href="/vaults">Choose a vault</Link>
              <a className="btn btn-line" href="#how">Read the rules</a>
            </div>
          </div>
          <Bars />
        </section>
      </div>
    </>
  );
}
