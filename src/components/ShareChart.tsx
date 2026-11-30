"use client";

import { useState } from "react";
import type { TimelinePoint, BanMarker } from "@/lib/queries";
import { pct } from "@/lib/ui";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (t: number) => {
  const d = new Date(t);
  return `${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}`;
};

type Mode = "total" | "top10";

/** Widen the x-range so a ban dated after the last weekly point still plots at the right edge. */
export function shareChartDomain(weekTimes: number[], banTimes: number[]): { minX: number; maxX: number } {
  const minX = weekTimes[0]!;
  const maxWeek = weekTimes[weekTimes.length - 1]!;
  const laterBans = banTimes.filter((t) => Number.isFinite(t) && t >= minX);
  return { minX, maxX: laterBans.length ? Math.max(maxWeek, ...laterBans) : maxWeek };
}

/**
 * Dependency-free SVG of an archetype's weekly meta share over the last ~12 months,
 * with dashed amber markers at B&R announcements affecting this format (#5), and a
 * toggle between share-of-the-whole-field and share-of-the-top-10-archetypes.
 */
export function ShareChart({ points, format, bans }: { points: TimelinePoint[]; format: string; bans: BanMarker[] }) {
  const [mode, setMode] = useState<Mode>("total");

  if (points.length < 3) {
    return <p className="text-sm text-neutral-500">Not enough history yet to chart this deck&apos;s share over time.</p>;
  }

  const denomOf = (p: TimelinePoint) => (mode === "total" ? p.total : p.top10);
  const shareOf = (p: TimelinePoint) => {
    const d = denomOf(p);
    return d > 0 ? p.n / d : 0;
  };

  const W = 760;
  const H = 200;
  const padL = 34;
  const padR = 10;
  const padT = 10;
  const padB = 24;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const times = points.map((p) => Date.parse(p.week));
  const shares = points.map(shareOf);
  const { minX, maxX } = shareChartDomain(times, bans.map((b) => Date.parse(b.date)));
  const spanX = maxX - minX || 1;
  const maxShare = Math.max(0.02, ...shares);

  const X = (t: number) => padL + ((t - minX) / spanX) * innerW;
  const Y = (s: number) => padT + (1 - s / maxShare) * innerH;

  const linePath = points.map((p, i) => `${i ? "L" : "M"}${X(times[i]).toFixed(1)},${Y(shares[i]).toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${X(maxX).toFixed(1)},${(padT + innerH).toFixed(1)} L${X(minX).toFixed(1)},${(padT + innerH).toFixed(1)} Z`;

  const yTicks = [0, maxShare / 2, maxShare];
  const xIdx = [0, Math.floor(points.length / 2), points.length - 1];

  const marks = bans.map((b) => ({ ...b, t: Date.parse(b.date) })).filter((b) => b.t >= minX && b.t <= maxX);

  const tab = (m: Mode, label: string) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      className={`rounded px-2 py-1 transition-colors ${
        mode === m ? "bg-emerald-600 text-white" : "text-neutral-400 hover:text-neutral-200"
      }`}
    >
      {label}
    </button>
  );

  return (
    <figure className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md border border-neutral-800 bg-neutral-900 p-0.5 text-xs font-medium">
          {tab("total", "Total meta")}
          {tab("top10", "Top 10 decks")}
        </div>
        <span className="text-xs text-neutral-500">
          {mode === "total" ? "share of the entire field" : "share among the top-10 archetypes"}
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${format} meta share over time`}>
        {yTicks.map((s, i) => (
          <g key={`y${i}`}>
            <line x1={padL} x2={W - padR} y1={Y(s)} y2={Y(s)} stroke="#262626" />
            <text x={padL - 5} y={Y(s) + 3} textAnchor="end" fontSize={9} fill="#737373">
              {pct(s, s < 0.1 ? 1 : 0)}
            </text>
          </g>
        ))}

        {marks.map((b, i) => {
          const color = b.affectsFormat ? "#f59e0b" : "#94a3b8"; // amber if this format changed, else muted slate
          return (
            <g key={`b${i}`}>
              <line
                x1={X(b.t)}
                x2={X(b.t)}
                y1={padT}
                y2={padT + innerH}
                stroke={color}
                strokeWidth={1}
                strokeDasharray="3 3"
                opacity={b.affectsFormat ? 0.8 : 0.45}
              />
              <circle cx={X(b.t)} cy={padT} r={3} fill={color} opacity={b.affectsFormat ? 1 : 0.7}>
                <title>{`B&R ${b.date} — ${b.label}`}</title>
              </circle>
            </g>
          );
        })}

        <path d={areaPath} fill="rgba(16,185,129,0.14)" />
        <path d={linePath} fill="none" stroke="#10b981" strokeWidth={1.75} strokeLinejoin="round" />

        {points.map((p, i) => (
          <circle key={`p${i}`} cx={X(times[i])} cy={Y(shares[i])} r={4} fill="transparent">
            <title>{`Week of ${p.week}: ${pct(shares[i], 1)} (${p.n}/${denomOf(p)} decks)`}</title>
          </circle>
        ))}

        {xIdx.map((idx, i) => (
          <text
            key={`x${i}`}
            x={X(times[idx])}
            y={H - 6}
            textAnchor={i === 0 ? "start" : i === xIdx.length - 1 ? "end" : "middle"}
            fontSize={9}
            fill="#737373"
          >
            {monthLabel(times[idx])}
          </text>
        ))}
      </svg>

      {marks.length > 0 && (
        <figcaption className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
          {marks.some((b) => b.affectsFormat) && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: "#f59e0b" }} aria-hidden /> B&amp;R affecting {format}
            </span>
          )}
          {marks.some((b) => !b.affectsFormat) && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: "#94a3b8" }} aria-hidden /> other-format B&amp;R
            </span>
          )}
          <span>· hover any line for details</span>
        </figcaption>
      )}
    </figure>
  );
}
