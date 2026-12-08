"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Copy = { simple: string; expert: string };
export type Mode = "simple" | "expert";

const ModeContext = createContext<{ mode: Mode; setMode: (m: Mode) => void }>({ mode: "simple", setMode: () => {} });

export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<Mode>("simple");
  useEffect(() => {
    const saved = window.localStorage.getItem("qfi-mode");
    // Restoring a saved preference after hydration; the server always renders "simple".
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved === "expert" || saved === "simple") setModeState(saved);
  }, []);
  const setMode = (m: Mode) => { setModeState(m); window.localStorage.setItem("qfi-mode", m); };
  return <ModeContext.Provider value={{ mode, setMode }}>{children}</ModeContext.Provider>;
}

export const useMode = () => useContext(ModeContext).mode;

export function ModeToggle() {
  const { mode, setMode } = useContext(ModeContext);
  return (
    <div className="mode-toggle" role="group" aria-label="Level of detail">
      <button type="button" aria-pressed={mode === "simple"} onClick={() => setMode("simple")}>Plain English</button>
      <button type="button" aria-pressed={mode === "expert"} onClick={() => setMode("expert")}>Expert</button>
    </div>
  );
}

/** Renders the plain or expert version of a piece of copy. */
export function Txt({ c, as: Tag = "p", className }: { c: Copy; as?: "p" | "span" | "h1" | "h2" | "h3" | "li"; className?: string }) {
  const mode = useMode();
  return <Tag className={className}>{c[mode]}</Tag>;
}

// ---------------------------------------------------------------------------
// Formatting (display only; the copy is formatted on the server)
// ---------------------------------------------------------------------------
const MINUS = "−";
export const pct = (v: number, d = 1) => `${v < 0 ? MINUS : ""}${Math.abs(v * 100).toFixed(d)}%`;
export const spct = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? MINUS : ""}${Math.abs(v * 100).toFixed(d)}%`;
export const usd = (v: number) => `${v < 0 ? MINUS : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
export const usdK = (v: number) => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(v >= 100_000 ? 0 : 1)}k` : usd(v));
export const num = (v: number, d = 2) => `${v < 0 ? MINUS : ""}${Math.abs(v).toFixed(d)}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthYear = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
export const longDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

// ---------------------------------------------------------------------------
// Colour roles. Categorical slots in fixed order (validated default palette);
// each entity keeps its colour everywhere on the site.
// ---------------------------------------------------------------------------
export const COLOR = {
  strategy: "var(--series-1)",
  agg: "var(--series-2)",
  spy: "var(--series-3)",
  cash: "var(--series-4)",
  inflation: "var(--text-tertiary)",
  SHY: "var(--fund-short)",
  IEF: "var(--fund-mid)",
  TLT: "var(--fund-long)",
} as const;

/** Text colour that stays readable on each fund fill. */
export const INK = { SHY: "#0e2a4f", IEF: "#ffffff", TLT: "#ffffff" } as const;

export const SERIES_NAME = { strategy: "The rule", agg: "Bond market (AGG)", spy: "Stocks (S&P 500)", cash: "Cash (T-bills)", inflation: "Inflation" } as const;
export const FUND_NAME = { SHY: "Short", IEF: "Medium", TLT: "Long" } as const;

// ---------------------------------------------------------------------------
// Layout pieces
// ---------------------------------------------------------------------------
export function Chapter({ id, n, title, children, tone }: { id: string; n?: string; title: string; children: ReactNode; tone?: "dark" }) {
  return (
    <section id={id} className={`chapter${tone === "dark" ? " chapter-dark" : ""}`} aria-labelledby={`${id}-title`}>
      <div className="wrap">
        <header className="chapter-head">
          {n && <span className="chapter-n">{n}</span>}
          <h2 id={`${id}-title`}>{title}</h2>
        </header>
        {children}
      </div>
    </section>
  );
}

export function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "good" | "bad" }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <strong className={`stat-value${tone ? ` tone-${tone}` : ""}`}>{value}</strong>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

export function LegendKey({ items }: { items: { label: string; color: string; dashed?: boolean; muted?: boolean }[] }) {
  return (
    <ul className="legend">
      {items.map(item => (
        <li key={item.label} className={item.muted ? "muted" : undefined}>
          <svg width="18" height="8" aria-hidden="true"><line x1="1" x2="17" y1="4" y2="4" stroke={item.color} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={item.dashed ? "3 3" : undefined} /></svg>
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** A "show as table" disclosure, so every chart value is reachable without hovering. */
export function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="data-table">
      <summary>Show the numbers</summary>
      <div className="table-scroll">
        <table>
          <caption>{caption}</caption>
          <thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>))}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

/** Tooltip body for Recharts: value first, series name second, short line key. */
export function TipBody({ title, rows }: { title: string; rows: { name: string; value: string; color: string }[] }) {
  return (
    <div className="tip">
      <div className="tip-title">{title}</div>
      {rows.map(r => (
        <div className="tip-row" key={r.name}>
          <svg width="12" height="6" aria-hidden="true"><line x1="1" x2="11" y1="3" y2="3" stroke={r.color} strokeWidth="2.5" strokeLinecap="round" /></svg>
          <strong>{r.value}</strong><span>{r.name}</span>
        </div>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(o => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}
