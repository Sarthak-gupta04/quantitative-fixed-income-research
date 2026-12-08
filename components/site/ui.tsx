"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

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
      <button type="button" aria-pressed={mode === "simple"} onClick={() => setMode("simple")}>Plain<span className="long"> English</span></button>
      <button type="button" aria-pressed={mode === "expert"} onClick={() => setMode("expert")}>Expert</button>
    </div>
  );
}

/** Light/dark switch. With no saved choice the page follows the system; the icon is chosen in CSS so the server render never mismatches. */
export function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const current = root.getAttribute("data-theme") ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = current === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { window.localStorage.setItem("qfi-theme", next); } catch { /* storage unavailable */ }
  };
  return (
    <button type="button" className="theme-toggle" onClick={toggle} aria-label="Switch between light and dark theme" title="Light / dark">
      <svg className="icon-moon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
      <svg className="icon-sun" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Read after hydration; the server cannot know the setting.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** Measured size of an element, so SVG charts draw at real pixel size (crisp text on phones). Null until measured. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(entries => {
      const r = entries[0].contentRect;
      setSize(prev => (prev && prev.width === Math.round(r.width) && prev.height === Math.round(r.height) ? prev : { width: Math.round(r.width), height: Math.round(r.height) }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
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
export const usdK = (v: number) => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(v >= 100_000 || Math.round(v) % 1000 === 0 ? 0 : 1)}k` : usd(v));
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

/** Text colour that stays readable on each fund fill (theme-aware). */
export const INK = { SHY: "var(--fund-short-ink)", IEF: "var(--fund-mid-ink)", TLT: "var(--fund-long-ink)" } as const;

export const SERIES_NAME = { strategy: "The rule", agg: "Bond market (AGG)", spy: "Stocks (S&P 500)", cash: "Cash (T-bills)", inflation: "Inflation" } as const;
export const FUND_NAME = { SHY: "Short", IEF: "Medium", TLT: "Long" } as const;

// ---------------------------------------------------------------------------
// Layout pieces
// ---------------------------------------------------------------------------
/** Short section names, used for the chapter kicker, the masthead and the "now reading" label. */
export const CHAPTER_LABEL: Record<string, string> = {
  bonds: "Bonds in brief", rule: "The rule", race: "Results", crises: "Crises", worth: "Worth it?", honesty: "Limits",
  evidence: "Luck or skill?", game: "Play", curve: "Yield curve", lab: "Lab", now: "Today", research: "Research", sources: "Sources",
};

export function Chapter({ id, n, title, children }: { id: string; n?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="chapter" aria-labelledby={`${id}-title`} data-chapter={n} data-label={CHAPTER_LABEL[id] ?? title}>
      <div className="wrap">
        <header className="chapter-head">
          <p className="kicker">{n && <span className="chapter-n">{n}</span>}<span>{CHAPTER_LABEL[id] ?? ""}</span></p>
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
