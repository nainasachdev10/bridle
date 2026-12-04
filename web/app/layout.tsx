import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Logo } from "@/components/Art";
import { Connect } from "@/components/Connect";
import { Nav } from "@/components/Nav";
import { EXPLORER, HOOK } from "@/lib/chain";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });

const REPO = "https://github.com/nainasachdev10/bridle";

export const metadata: Metadata = {
  title: "Bridle: liquidity on a short rein",
  description: "Uniswap v4 vaults run by curators under enforceable mandates, scored against simply holding.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`}>
      <body>
        <div className="top-bar">
          <div className="wrap">
            <header className="top">
              <Link href="/" className="brand" aria-label="Bridle home">
                <Logo height={34} />
              </Link>
              <Nav />
              <Connect />
            </header>
          </div>
        </div>
        <main>{children}</main>
        <footer className="foot">
          <div className="wrap foot-in">
            <div>
              <Logo height={36} />
              <p>Uniswap v4 liquidity managed by curators who can only move it inside rules they signed, and an exit that never closes.</p>
            </div>
            <div>
              <h4 className="display">Explore</h4>
              <nav>
                <Link href="/vaults">All vaults</Link>
                <Link href="/#how">How it works</Link>
                <Link href="/#scoring">Scoring</Link>
              </nav>
            </div>
            <div>
              <h4 className="display">On chain</h4>
              <nav>
                <a href={`${EXPLORER}/address/${HOOK}`}>Hook contract</a>
                <a href={REPO}>Source code</a>
                <span className="muted">Unichain Sepolia testnet</span>
              </nav>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
