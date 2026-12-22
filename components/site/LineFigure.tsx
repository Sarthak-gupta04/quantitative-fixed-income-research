"use client";

import type { ReactNode } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type LabelProps } from "recharts";

/**
 * Every Recharts line chart on the site, described as data. This module is the only one that
 * imports the chart library, and pages load it lazily (see Figure in ./ui), so the library is
 * fetched and run only when the first chart nears the screen, not while the page is loading.
 */

type Tick = number | string;
type Label = { value: string; position: NonNullable<LabelProps["position"]>; fontSize?: number; fill?: string; fontFamily?: string };
type Domain = [number | "auto", number | "auto"];

export interface FigureLine {
  /** The data field drawn. */
  key: string;
  /** React key when it must differ from `key` (a new id redraws the line from the start). */
  id?: string;
  color: string;
  width: number;
  opacity?: number;
  dash?: string;
  /** Draws in over `duration` ms when set (Plain mode); otherwise appears complete. */
  animate?: { duration: number; easing?: "ease-out" };
  dot?: (props: { cx?: number; cy?: number; index?: number }) => ReactNode;
  activeDot?: { r: number; strokeWidth: number; stroke: string };
  connectNulls?: boolean;
}

export interface FigureSpec {
  data: object[];
  margin: { top: number; right: number; left: number; bottom: number };
  x: { key: string; numeric?: boolean; domain?: Domain; ticks?: Tick[]; format: (v: Tick) => string };
  y: { domain?: Domain; ticks?: number[]; format: (v: number) => string; width: number; log?: boolean };
  areas?: { id: string; x1: number; x2: number; label?: Label }[];
  /** Reference lines across the plot: `y` for a level, `x` for a moment. */
  rules?: { id: string; x?: Tick; y?: number; stroke: string; dash: string; label?: Label }[];
  /** Tooltip body for the hovered x value; `cursor` draws the vertical hairline. */
  tip?: (label: Tick) => ReactNode;
  cursor?: boolean;
  lines: FigureLine[];
}

const AXIS = { fontSize: 12, fill: "var(--text-secondary)" };

export default function LineFigure({ spec }: { spec: FigureSpec }) {
  const { data, margin, x, y, areas = [], rules = [], tip, cursor, lines } = spec;
  return (
    <ResponsiveContainer>
      <LineChart data={data} margin={margin}>
        <CartesianGrid stroke="var(--grid)" vertical={false} />
        {areas.map(a => <ReferenceArea key={a.id} x1={a.x1} x2={a.x2} fill="var(--highlight)" fillOpacity={1} ifOverflow="hidden" label={a.label} />)}
        {rules.map(r => <ReferenceLine key={r.id} x={r.x} y={r.y} stroke={r.stroke} strokeDasharray={r.dash} label={r.label} />)}
        <XAxis dataKey={x.key} type={x.numeric ? "number" : "category"} domain={x.domain} ticks={x.ticks} interval={x.numeric ? undefined : 0}
          tickFormatter={x.format} tick={AXIS} tickLine={false} axisLine={false} />
        <YAxis scale={y.log ? "log" : "auto"} domain={y.domain} ticks={y.ticks} tickFormatter={y.format} tick={AXIS} tickLine={false} axisLine={false}
          width={y.width} allowDataOverflow={y.log} />
        {tip && (
          <Tooltip isAnimationActive={false} cursor={cursor ? { stroke: "var(--text-tertiary)" } : undefined}
            content={({ active, payload, label }) => (active && payload?.length && label != null ? tip(label as Tick) : null)} />
        )}
        {lines.map(l => (
          <Line key={l.id ?? l.key} dataKey={l.key} stroke={l.color} strokeWidth={l.width} strokeOpacity={l.opacity ?? 1} strokeDasharray={l.dash}
            dot={l.dot ?? false} activeDot={l.activeDot} connectNulls={l.connectNulls}
            isAnimationActive={!!l.animate} animationDuration={l.animate?.duration} animationEasing={l.animate?.easing} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
