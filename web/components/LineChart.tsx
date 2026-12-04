"use client";

import { useState } from "react";

export type Series = { label: string; color: string; values: number[]; dashed?: boolean };

const W = 720;
const H = 300;
const L = 64; // label gutter
const R = 16;
const T = 18;
const B = 36;

/** Axis label as "vs holding": 1.0012 -> "+0.12%", with enough decimals that no two labels repeat. */
const pct = (v: number, span: number) => {
  const p = (v - 1) * 100;
  const s = p.toFixed(span < 0.002 ? 3 : 2);
  return Number(s) === 0 ? "0%" : `${p > 0 ? "+" : "−"}${s.replace("-", "")}%`;
};

/**
 * Lines that all start at 1.0 (= simply holding). With no data yet it still draws the 1.0 line and says why,
 * so an empty vault reads as "not started", not "broken". `knot` marks one point (a breach) in vermilion.
 */
export function LineChart({
  series,
  empty,
  knot,
}: {
  series: Series[];
  empty: string;
  knot?: { series: number; index: number };
}) {
  const n = Math.max(0, ...series.map((s) => s.values.length));
  const all = series.flatMap((s) => s.values);
  const lo = Math.min(1, ...all);
  const hi = Math.max(1, ...all);
  const pad = (hi - lo) * 0.15 || 0.01;
  const [y0, y1] = [lo - pad, hi + pad];
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(n - 1, 1);
  const y = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const path = (v: number[]) => v.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => y0 + f * (y1 - y0));
  const xs = n > 1 ? [...new Set([0, Math.floor((n - 1) / 2), n - 1])] : [];
  const [hover, setHover] = useState<number | null>(null);
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - b.left) / b.width) * W;
    setHover(n > 1 ? Math.max(0, Math.min(n - 1, Math.round(((sx - L) / (W - L - R)) * (n - 1)))) : null);
  };
  const tag =
    hover === null
      ? ""
      : [hover === 0 ? "START" : `EPOCH ${hover}`, ...series.filter((s) => s.values[hover] !== undefined).map((s) => `${s.label.split(" ").at(-1)!.toUpperCase()} ${pct(s.values[hover], 1)}`)].join(" · ");
  const tagW = tag.length * 7.4 + 16;
  const tagX = hover === null ? 0 : Math.max(L, Math.min(W - R - tagW, x(hover) - tagW / 2));

  return (
    <figure className="chart">
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => s.label).join(" versus ")} onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" />
              <text x={L - 10} y={y(t) + 4} textAnchor="end" className="tick">{pct(t, y1 - y0)}</text>
            </g>
          ))}
          <line x1={L} x2={W - R} y1={y(1)} y2={y(1)} className="base" />
          {xs.map((i) => (
            <text key={i} x={x(i)} y={H - 12} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="tick">
              {i === 0 ? "START" : `EPOCH ${i}`}
            </text>
          ))}
          {n > 1 &&
            series.map((s) => (
              <path
                key={s.label}
                d={path(s.values)}
                className="line"
                stroke={s.color}
                strokeDasharray={s.dashed ? "6 5" : undefined}
              />
            ))}
          {hover !== null && (
            <g className="hover" aria-hidden="true">
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />
              {series.map((s) => s.values[hover] !== undefined && <circle key={s.label} cx={x(hover)} cy={y(s.values[hover])} r={4} fill={s.color} />)}
              <rect x={tagX} y={T - 14} width={tagW} height={22} />
              <text x={tagX + 8} y={T + 1}>{tag}</text>
            </g>
          )}
          {knot && n > 1 && (
            <circle cx={x(knot.index)} cy={y(series[knot.series].values[knot.index])} r={5.5} className="knot-dot" />
          )}
        </svg>
        {n < 2 && (
          <div className="chart-empty">
            <span className="label">0% = simply holding</span>
            <p className="muted small">{empty}</p>
          </div>
        )}
      </div>
      <figcaption>
        {series.map((s) => (
          <span key={s.label} className="key" style={{ ["--c" as string]: s.color }}>{s.label}</span>
        ))}
        {knot && <span className="key" style={{ ["--c" as string]: "var(--vermilion)" }}>Breach</span>}
      </figcaption>
    </figure>
  );
}
