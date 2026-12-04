"use client";

import { useState } from "react";
import { EXPLORER } from "@/lib/chain";
import { short } from "@/lib/format";
import { connect, disconnect, reason, useWallet, walletClient } from "@/lib/wallet";

/** Header wallet button: connect, then switch network if needed, then the address with a small menu. */
export function Connect() {
  const { account, wrongChain } = useWallet();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const run = (f: () => Promise<unknown>) => () => f().then(() => setError(null), (e) => setError(reason(e)));

  if (!account)
    return (
      <button className="btn btn-line btn-sm" onClick={run(connect)} title={error ?? undefined}>
        {error?.startsWith("No browser wallet") ? "No wallet found" : "Connect wallet"}
      </button>
    );
  if (wrongChain)
    return (
      <button className="btn btn-sm" onClick={run(walletClient)} title={error ?? undefined}>
        Switch to Unichain Sepolia
      </button>
    );
  // <details> gives a keyboard-accessible dropdown without extra state; each item closes it
  const close = (e: React.MouseEvent) => e.currentTarget.closest("details")?.removeAttribute("open");
  return (
    <details className="wallet-menu">
      <summary className="wallet-chip mono" aria-label="Wallet menu">{short(account)}</summary>
      <div className="menu" role="menu">
        <button role="menuitem" onClick={(e) => { navigator.clipboard?.writeText(account).then(() => setCopied(true)); setTimeout(() => setCopied(false), 1500); close(e); }}>
          {copied ? "Copied" : "Copy address"}
        </button>
        <a role="menuitem" href={`${EXPLORER}/address/${account}`} target="_blank" rel="noreferrer" onClick={close}>View on explorer ↗</a>
        <button role="menuitem" onClick={(e) => { close(e); void disconnect(); }}>Disconnect</button>
      </div>
    </details>
  );
}
