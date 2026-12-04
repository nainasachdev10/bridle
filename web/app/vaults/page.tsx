"use client";

import { useVaultRows, VaultCards, VaultTable } from "@/components/Vaults";

export default function VaultsPage() {
  const { rows, error } = useVaultRows();
  return (
    <div className="wrap">
      <section className="section" style={{ paddingTop: "var(--s7)" }}>
        <div className="section-head">
          <span className="label">All vaults · Unichain Sepolia</span>
          <h1 className="display">Pick a curator, then follow their line</h1>
          <p className="lede">Each vault is one Uniswap pool run by one curator under signed rules, scored every 5 minutes against simply holding. Open one to deposit test tokens.</p>
        </div>
        <VaultTable rows={rows} error={error} />
      </section>
      <section className="section" style={{ paddingBottom: "var(--s9)" }}>
        <div className="section-head">
          <h2 className="display">Filed by temperament</h2>
          <p className="lede">Stripes for calm, hatching for automated, rings for the demo.</p>
        </div>
        <VaultCards rows={rows} />
      </section>
    </div>
  );
}
