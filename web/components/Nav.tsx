"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { VAULTS } from "@/lib/chain";

const LINKS = [
  ["scoring", "Scoring", "/#scoring"],
  ["vaults", "Vaults", `/vault/${VAULTS[0].address}`], // straight to a dashboard; its switcher and "All vaults" cover the rest
  ["how", "How it works", "/#how"],
] as const;

/** Top navigation. On the home page the link of the section in view is marked; on a vault page, "Vaults". */
export function Nav() {
  const path = usePathname();
  const home = path === "/";
  const [inView, setInView] = useState<string | null>(null);

  useEffect(() => {
    if (!home) return setInView(null);
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && setInView(e.target.id)),
      { rootMargin: "-40% 0px -55% 0px" }, // the section crossing the middle of the screen
    );
    LINKS.forEach(([id]) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [home]);

  // Vaults is its own page (and every /vault/... page); the other two are sections of the home page
  const active = (id: string) => (id === "vaults" ? !!path?.startsWith("/vault") : home && inView === id);
  return (
    <nav className="nav" aria-label="Main">
      {LINKS.map(([id, label, href]) => (
        <Link key={id} href={href} className={active(id) ? "active" : undefined} aria-current={active(id) ? "true" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
