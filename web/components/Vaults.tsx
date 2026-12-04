"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { status, StatusChip } from "@/components/ui";
import { VAULTS } from "@/lib/chain";
import { sharesUsd, short, usdShort, vsHold } from "@/lib/format";
import { readRecords, readSummary, type EpochRecord, type VaultSummary } from "@/lib/read";

export type Row = VaultSummary & Omit<(typeof VAULTS)[number], "address"> & { records: EpochRecord[] };

/** Every vault's summary and records, best score first, re-read every 30 s while the tab is visible. */
export function useVaultRows() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const load = () =>
      Promise.all(
        VAULTS.map(async (v) => {
          const s = await readSummary(v.address);
          return { ...v, ...s, records: await readRecords(v.address, s.recordCount) };
        }),
      )
        .then((r) => setRows(r.sort((a, b) => (b.index > a.index ? 1 : b.index < a.index ? -1 : 0))))
        .then(() => setError(null), (e) => setError(String(e?.shortMessage ?? e)));
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 30_000);
    return () => clearInterval(t);
  }, []);
  return { rows, error };
}

const FILTERS = [
  { key: "all", label: "All" },
  { key: "Active", label: "Active" },
  { key: "Not bonded", label: "Not bonded" },
  { key: "Safe mode", label: "Safe mode" },
] as const;

/** The leaderboard: one row per vault, filterable by status; a row opens its vault. */
export function VaultTable({ rows, error }: { rows: Row[] | null; error: string | null }) {
  const router = useRouter();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const shown = useMemo(() => rows?.filter((r) => filter === "all" || status(r).text === filter) ?? [], [rows, filter]);
  const count = (k: string) => rows?.filter((r) => k === "all" || status(r).text === k).length ?? 0;
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Filter vaults by status">
        {FILTERS.map((f) => (
          <button key={f.key} role="tab" aria-selected={filter === f.key} className={filter === f.key ? "on" : undefined} onClick={() => setFilter(f.key)}>
            {f.label}<span>{rows ? count(f.key) : ""}</span>
          </button>
        ))}
      </div>
      {error && <p className="empty">Couldn't reach Unichain Sepolia right now ({error}). Refresh to try again.</p>}
      {!rows && !error && <p className="empty">Reading the vaults from Unichain Sepolia…</p>}
      {rows && shown.length === 0 && <p className="empty">No vault is in this state right now.</p>}
      {rows && shown.length > 0 && (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Vault</th><th>Curator</th><th>Status</th><th className="num">Score vs holding</th>
                <th className="num">Deposits</th><th className="num">Epochs</th><th className="num">Beat holding</th><th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.address} className="link" onClick={() => router.push(`/vault/${r.address}`)}>
                  <td>
                    <Link href={`/vault/${r.address}`} style={{ textDecoration: "none" }}><strong>{r.label}</strong></Link>
                    <span className="sub">{r.blurb}</span>
                  </td>
                  <td className="mono">{short(r.curator)}</td>
                  <td><StatusChip v={r} /></td>
                  <td className="num">{r.recordCount === 0 ? "not scored yet" : vsHold(r.index)}</td>
                  <td className="num">{usdShort(sharesUsd(r.totalSupply, r.records))}</td>
                  <td className="num">{r.recordCount}</td>
                  <td className="num">{r.goodEpochs.toString()}</td>
                  <td className="go">Open →</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Three equal cards; each one's engraved header shows its temperament (stripes, hatching, rings). */
export function VaultCards({ rows }: { rows: Row[] | null }) {
  return (
    <div className="filed">
      {VAULTS.map((v) => {
        const r = rows?.find((x) => x.address === v.address);
        return (
          <Link key={v.address} href={`/vault/${v.address}`} className="file">
            <div className={`file-art file-${v.strip}`} aria-hidden="true"><i /></div>
            <div className="file-body">
              <h3 className="display">{v.label}</h3>
              <p>{v.blurb}</p>
              <div className="file-foot">
                {r ? <StatusChip v={r} /> : <span className="label">Reading…</span>}
                <span className="mono small">{r && r.recordCount > 0 ? `${vsHold(r.index)} vs holding · ${r.recordCount} epochs` : "not scored yet"}</span>
              </div>
              <span className="entry-go">Open vault →</span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
