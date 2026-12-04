"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { VAULTS, EXPLORER, WETH_IS_TOKEN0 } from "@/lib/chain";
import { bps, minutes, sharesUsd, short, usd, usdShort, vsHold } from "@/lib/format";
import { inBand, readDetail, type Mandate, type VaultDetail } from "@/lib/read";
import { Act } from "./Act";
import { Console } from "./Console";
import { LineChart } from "./LineChart";
import { StatusChip } from "./ui";

const TERMS: { key: keyof Mandate; label: string; fmt: (v: number) => string; hint: string }[] = [
  { key: "perfFeeBps", label: "Performance fee", fmt: bps, hint: "Paid in new shares, only on gains above the previous best. Can only go down." },
  { key: "maxDrawdownBps", label: "Breach line", fmt: bps, hint: "If the score falls this far below its best, the curator's bond burns and the vault stops." },
  { key: "oracleBandBps", label: "Price band", fmt: bps, hint: "Moves and deposits only happen while the pool is this close to the oracle price." },
  { key: "maxOracleDistanceTicks", label: "Range distance", fmt: (v) => `${v} ticks`, hint: "Every range has to sit within this many ticks of the oracle price." },
  { key: "minWidthTicks", label: "Minimum range width", fmt: (v) => `${v} ticks`, hint: "No razor-thin ranges: each one must be at least this wide." },
  { key: "maxRanges", label: "Maximum ranges", fmt: String, hint: "How many separate ranges the curator may hold at once." },
  { key: "maxTurnoverBpsPerEpoch", label: "Turnover limit", fmt: bps, hint: "How much of the vault may be moved around in one epoch." },
  { key: "cooldown", label: "Cooldown", fmt: (s) => `${s} s`, hint: "The shortest wait between two rebalances." },
  { key: "epochLength", label: "Epoch length", fmt: minutes, hint: "How often the vault is scored against holding." },
  { key: "amendmentDelay", label: "Notice for rule changes", fmt: minutes, hint: "New terms wait this long before applying, so you can leave first." },
  { key: "maxIdleEpochs", label: "Idle limit", fmt: (v) => `${v} epochs`, hint: "A curator who does nothing for this long is treated as gone, and the vault stops safely." },
];

/** USD per ETH at a tick (tWETH 18 decimals, tUSDC 6). */
const usdAt = (tick: number) => (WETH_IS_TOKEN0 ? 1.0001 ** tick * 1e12 : 1e12 / 1.0001 ** tick);

export function VaultView({ address }: { address: `0x${string}` }) {
  const meta = VAULTS.find((v) => v.address === address)!;
  const [d, setD] = useState<VaultDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const load = useCallback(
    () => readDetail(address).then((x) => (setD(x), setError(null))).catch((e) => setError(String(e?.shortMessage ?? e))),
    [address],
  );
  useEffect(() => {
    load();
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    const r = setInterval(() => document.visibilityState === "visible" && load(), 20_000); // epochs close every 5 min
    return () => (clearInterval(t), clearInterval(r));
  }, [load]);

  const breach = d ? d.records.findIndex((r) => r.breached) : -1;
  const bandOk = d !== null && inBand(d);
  const changed = d?.pending ? TERMS.filter((t) => d.pending![t.key] !== d.mandate[t.key]) : [];
  // one share vs holding, both starting at 1.0; the hold line is NAV / index (the index compounds NAV/hold)
  const base = d && d.records.length > 0 ? Number(d.records[0].holdPerShare) : 1;
  const nav = d ? [1, ...d.records.map((r) => Number(r.navPerShare) / base)] : [];
  const hold = d ? [1, ...d.records.map((r) => Number((r.navPerShare * 10n ** 18n) / r.index) / base)] : [];

  const [tab, setTab] = useState<"rules" | "history" | "curator">("rules");
  const kpis = d && [
    {
      label: "Score vs holding",
      value: d.recordCount === 0 ? "–" : vsHold(d.index),
      note: d.recordCount === 0 ? "first epoch not closed yet" : `best ${vsHold(d.highWaterMark)}, before fees`,
      tone: d.recordCount === 0 ? "" : d.index >= 10n ** 18n ? "up" : "down",
    },
    { label: "Epochs beating holding", value: `${d.goodEpochs} / ${d.recordCount}`, note: `scored every ${minutes(d.mandate.epochLength)}`, tone: "" },
    { label: "Deposits", value: usdShort(sharesUsd(d.totalSupply, d.records)), note: `cap ${usdShort(sharesUsd(d.capacity, d.records))}, grows with good epochs`, tone: "" },
    { label: "Curator bond", value: usdShort(sharesUsd(d.postedBond, d.records)), note: `burned if the score falls ${bps(d.mandate.maxDrawdownBps)} below its best`, tone: "" },
  ];

  return (
    <div className="wrap vault">
      <div className="crumbs">
        <Link href="/#vaults">← All vaults</Link>
        <nav className="switch" aria-label="Switch vault">
          {VAULTS.map((v) => (
            <Link key={v.address} href={`/vault/${v.address}`} className={v.address === address ? "on" : undefined} aria-current={v.address === address ? "page" : undefined}>
              <span className={`strip strip-${v.strip}`} />{v.label}
            </Link>
          ))}
        </nav>
      </div>

      <header className="vault-head">
        <div>
          <div className="vault-title">
            <h1 className="display">{meta.label}</h1>
            {d ? <StatusChip v={d} /> : <span className="label">Reading…</span>}
            {breach >= 0 && <span className="chip chip-breach">Breached</span>}
          </div>
          <p className="muted">{meta.blurb}</p>
        </div>
        <dl className="vault-meta mono small">
          <div><dt>Priced by</dt><dd>{meta.feed}</dd></div>
          {d && <div><dt>Curator</dt><dd><a href={`${EXPLORER}/address/${d.curator}`} target="_blank" rel="noreferrer">{short(d.curator)}</a></dd></div>}
          <div><dt>Vault</dt><dd><a href={`${EXPLORER}/address/${address}`} target="_blank" rel="noreferrer">{short(address)}</a></dd></div>
        </dl>
      </header>

      {error && <p className="empty">Couldn't reach Unichain Sepolia right now ({error}). Refresh to try again.</p>}

      {d?.pending && (
        <div className="notice">
          <strong>New rules proposed.</strong>{" "}
          {d.safeMode
            ? "This vault has stopped, so these rules will never apply."
            : now < d.applyAfter
              ? `They can apply in ${minutes(d.applyAfter - now)}. If you disagree, withdraw before then: withdrawals never need permission.`
              : "Their notice period is over; anyone can apply them now."}
          <ul>
            {changed.map((t) => (
              <li key={t.key}>
                {t.label}: {t.fmt(d.mandate[t.key])} → <strong>{t.fmt(d.pending![t.key])}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
      {d?.safeMode && (
        <div className="notice bad">
          <strong>This vault has stopped{breach >= 0 ? " after a breach" : " because its curator went quiet"}.</strong> Nothing
          moves any more and every position is idle. Withdrawals work as always.
          {breach >= 0 && " The curator's bond was burned, so every other holder's share grew."}
        </div>
      )}

      <div className="dash">
        <div className="dash-main">
          {kpis ? (
            <div className="kpis">
              {kpis.map((k) => (
                <div key={k.label} className="kpi">
                  <span className="label">{k.label}</span>
                  <b className={`display ${k.tone}`}>{k.value}</b>
                  <span className="small muted">{k.note}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty">Reading the vault from Unichain Sepolia…</p>
          )}

          {d && (
            <>
              <section className="panel">
                <div className="panel-head">
                  <h2>One share vs simply holding</h2>
                  <span className="chip chip-live">On chain</span>
                </div>
                <LineChart
                  series={[
                    { label: "If simply held", color: "var(--ink)", values: hold, dashed: true },
                    { label: "One vault share", color: "var(--cobalt)", values: nav },
                  ]}
                  knot={breach >= 0 ? { series: 1, index: breach + 1 } : undefined}
                  empty={`Nothing scored yet. The lines start when the first ${minutes(d.mandate.epochLength)} epoch closes.`}
                />
              </section>

              <div className="panel-row">
                <section className="panel">
                  <div className="panel-head"><h2>Liquidity ranges</h2><span className="small muted">{d.positions.length} of {d.mandate.maxRanges}</span></div>
                  {d.positions.length === 0 ? (
                    <p className="muted">No positions: all capital is idle in the vault.</p>
                  ) : (
                    <table className="flat">
                      <thead><tr><th>USD per ETH</th><th className="num">Weight</th><th>Fees</th></tr></thead>
                      <tbody>
                        {d.positions.map((p) => {
                          const [lo, hi] = [usdAt(p.tickLower), usdAt(p.tickUpper)].sort((a, b) => a - b);
                          const live = d.poolUsd >= lo && d.poolUsd < hi;
                          return (
                            <tr key={`${p.tickLower}:${p.tickUpper}`}>
                              <td className="mono">{usd(Math.round(lo))} – {usd(Math.round(hi))}</td>
                              <td className="num">{bps(p.weightBps)}</td>
                              <td>{live ? <span className="chip chip-live">In range</span> : <span className="chip chip-paused">Waiting</span>}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </section>
                <section className="panel">
                  <div className="panel-head"><h2>Prices</h2></div>
                  <dl className="prices">
                    <div><dt className="label">Chainlink</dt><dd className="display">{d.oracleUsd === null ? "Stale" : usd(Math.round(d.oracleUsd))}</dd></div>
                    <div><dt className="label">Uniswap pool</dt><dd className="display">{usd(Math.round(d.poolUsd))}</dd></div>
                  </dl>
                  <p className="small muted">
                    {d.oracleUsd === null
                      ? "The oracle is too old: deposits and moves pause, withdrawals don't."
                      : bandOk
                        ? `Within the ${bps(d.mandate.oracleBandBps)} band, so deposits and moves can run.`
                        : `Outside the ${bps(d.mandate.oracleBandBps)} band, so deposits and moves pause. Anyone can move the pool back from the deposit card.`}
                  </p>
                </section>
              </div>

              <section className="panel">
                <div className="tabs" role="tablist" aria-label="Vault details">
                  {([["rules", "Rules"], ["history", `History (${d.recordCount})`], ["curator", "Curator console"]] as const).map(([k, label]) => (
                    <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : undefined} onClick={() => setTab(k)}>{label}</button>
                  ))}
                </div>
                <div className="tab-body">
                  {tab === "rules" && (
                    <>
                      <p className="small muted">The hook checks every move against these terms. The curator can't break them, only propose new ones with notice.</p>
                      <div className="terms">
                        {TERMS.map((t) => (
                          <div key={t.key} className="term">
                            <span className="label">{t.label}</span>
                            <b>{t.fmt(d.mandate[t.key])}</b>
                            <span>{t.hint}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  {tab === "history" &&
                    (d.records.length === 0 ? (
                      <p className="muted">No epoch has closed yet.</p>
                    ) : (
                      <div className="scroll">
                        <table className="flat">
                          <thead>
                            <tr><th>Epoch</th><th>Closed</th><th className="num">That epoch</th><th className="num">Score so far</th><th className="num">Curator fee</th><th className="num">Turnover</th><th></th></tr>
                          </thead>
                          <tbody>
                            {[...d.records].reverse().map((r) => (
                              <tr key={String(r.epoch)}>
                                <td className="mono">{String(r.epoch).padStart(3, "0")}</td>
                                <td className="small">{new Date(Number(r.closedAt) * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</td>
                                <td className={`num ${r.ratio >= 10n ** 18n ? "up" : "down"}`}>{vsHold(r.ratio)}</td>
                                <td className="num">{vsHold(r.index)}</td>
                                <td className="num">{r.feeShares === 0n ? "–" : `$${(Number((r.feeShares * r.navPerShare) / 10n ** 18n) / 1e6).toFixed(4)}`}</td>
                                <td className="num">{bps(r.turnoverBps)}</td>
                                <td>{r.breached && <span className="chip chip-breach">Breach</span>}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))}
                  {tab === "curator" && (
                    <>
                      <p className="small muted">Try any ranges and watch every rule check live. Only the curator can sign a move; anyone can run a queued move or score the epoch.</p>
                      <Console vault={address} d={d} fee={meta.fee} tickSpacing={meta.tickSpacing} bandOk={bandOk} onDone={load} />
                    </>
                  )}
                </div>
              </section>
            </>
          )}
        </div>

        <aside className="dash-aside" id="act">
          {d ? <Act vault={address} d={d} fee={meta.fee} tickSpacing={meta.tickSpacing} onDone={load} /> : <div className="card act"><span className="label">Reading the vault…</span></div>}
          <p className="small muted aside-note">Withdraw any time: your exact share of every position, in both tokens. No lockup, no fee, no permission.</p>
        </aside>
      </div>
    </div>
  );
}
