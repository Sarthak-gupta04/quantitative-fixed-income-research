"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

export type Copy = { simple: string; expert: string };
export type Mode = "simple" | "expert";

// ---------------------------------------------------------------------------
// Reading level. Two ways to read the same page:
//   Plain English: everyday words, and charts that draw, count and demo themselves.
//   Expert: exact figures, methods and tests, open tables, and no motion at all.
// The level lives on <html data-mode>, set before the first paint by the head
// script (from ?mode= or the saved choice), so CSS-switched copy never flashes.
// ---------------------------------------------------------------------------
const MODE_EVENT = "qfi-mode";
const readMode = (): Mode => (document.documentElement.dataset.mode === "expert" ? "expert" : "simple");
const subscribeMode = (onChange: () => void) => {
  window.addEventListener(MODE_EVENT, onChange);
  return () => window.removeEventListener(MODE_EVENT, onChange);
};
let flashTimer = 0;

/** The block being read: the element under the reading line, lifted to a figure or section that will not itself swap out. */
function readingAnchor() {
  const hit = document.elementFromPoint(window.innerWidth / 2, Math.min(160, window.innerHeight / 3));
  return hit?.closest<HTMLElement>(".panel, .card, .chapter-head, .guess, .hero-figure, .proof, .steps, .limits, .findings, section") ?? null;
}

export function setMode(next: Mode) {
  const root = document.documentElement;
  if (readMode() === next) return;
  // Text above the reader changes length (and tables open in Expert); keep what is being read in place.
  const anchor = readingAnchor();
  const before = anchor?.getBoundingClientRect().top ?? 0;
  root.dataset.mode = next;
  try { window.localStorage.setItem("qfi-mode", next); } catch { /* storage unavailable */ }
  // Mark the passages that changed for a moment, so the reader sees what the switch did.
  root.setAttribute("data-flash", "");
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => root.removeAttribute("data-flash"), 2200);
  window.dispatchEvent(new Event(MODE_EVENT));
  if (anchor) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const delta = anchor.getBoundingClientRect().top - before;
      if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
    }));
  }
}

export const useMode = (): Mode => useSyncExternalStore(subscribeMode, readMode, () => "simple");

export function ModeToggle() {
  const mode = useMode();
  return (
    <div className="mode-toggle" role="group" aria-label="Reading level">
      <button type="button" aria-pressed={mode === "simple"} onClick={() => setMode("simple")} title="Everyday words, with charts that move">Plain<span className="long"> English</span></button>
      <button type="button" aria-pressed={mode === "expert"} onClick={() => setMode("expert")} title="Exact figures, methods and tests, without animation">Expert</button>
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
const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (onChange: () => void) => {
  const q = window.matchMedia(REDUCED);
  q.addEventListener("change", onChange);
  return () => q.removeEventListener("change", onChange);
};
export const usePrefersReducedMotion = () => useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => false);

/** What fades up into place as it scrolls into view in Plain English. Nothing nests inside another target. */
const REVEAL = ".chapter-head, .chapter .lede, .chapter .panel, .chapter .card, .findings > li, .limits > li, .paper, .steps:not(.interactive) > li";

/**
 * Page-level motion for Plain English: chapter rules draw in and figures fade up as they arrive.
 * What is already on screen stays put, so nothing blinks on load; Expert mode shows everything at once.
 */
export function MotionLayer() {
  const motion = useMotion();
  useEffect(() => {
    const root = document.documentElement;
    if (!motion) { root.classList.remove("reveal-on"); return; }
    const targets = Array.from(document.querySelectorAll<HTMLElement>(REVEAL));
    const fold = window.innerHeight * 0.92;
    targets.forEach(el => {
      el.setAttribute("data-reveal", "");
      if (el.getBoundingClientRect().top < fold) el.classList.add("is-in");
    });
    root.classList.add("reveal-on");
    const observer = new IntersectionObserver(entries => {
      let k = 0;
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        el.style.setProperty("--reveal-delay", `${Math.min(k++, 4) * 90}ms`);
        el.classList.add("is-in");
        observer.unobserve(el);
      }
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
    targets.filter(el => !el.classList.contains("is-in")).forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [motion]);
  return null;
}

/** True when the page should animate: Plain English, and the reader has not asked for reduced motion. */
export function useMotion() {
  const mode = useMode();
  const reduced = usePrefersReducedMotion();
  return mode === "simple" && !reduced;
}

/** One-shot visibility: true from the first time the element is at least `threshold` on screen. */
export function useInView<T extends Element>(threshold = 0.35) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setSeen(true); observer.disconnect(); }
    }, { threshold });
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold, seen]);
  return [ref, seen] as const;
}

/** 0 → 1 over `duration` ms once `run` turns true (ease-out). Jumps to 1 when motion is off. */
export function useTween(run: boolean, motion: boolean, duration = 1100, delay = 0) {
  // Starts at the end state, so the server render and no-JS readers see final values.
  const [t, setT] = useState(1);
  useEffect(() => {
    if (!motion) {
      // Expert mode and reduced motion show the end state at once.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setT(1);
      return;
    }
    if (!run) { setT(0); return; }
    let raf = 0;
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now + delay;
      const p = Math.min(1, Math.max(0, (now - start) / duration));
      setT(1 - (1 - p) ** 3);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, motion, duration, delay]);
  return t;
}

/**
 * A number that counts up from zero when it scrolls into view (Plain English only).
 * Takes the formatted text ("−2.9%", "$29,512", "0.42") and animates its first number,
 * keeping the prefix, suffix and decimals. Screen readers get the final text.
 */
export function CountUp({ text, duration = 1300 }: { text: string; duration?: number }) {
  const motion = useMotion();
  const [ref, seen] = useInView<HTMLSpanElement>(0.5);
  const t = useTween(seen, motion, duration);
  const m = text.match(/(\d[\d,]*)(\.\d+)?/);
  if (!m || t >= 1) return <span ref={ref}>{text}</span>;
  const target = Number((m[1] + (m[2] ?? "")).replace(/,/g, ""));
  const decimals = m[2] ? m[2].length - 1 : 0;
  const now = (target * t).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: m[1].includes(",") });
  return (
    <span ref={ref}>
      <span aria-hidden="true">{text.slice(0, m.index) + now + text.slice((m.index ?? 0) + m[0].length)}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/** A number that glides to each new value (Plain English); in Expert it simply changes. */
export function AnimatedNumber({ value, format, start, duration = 650 }: { value: number; format: (v: number) => string; start?: number; duration?: number }) {
  const motion = useMotion();
  const from = useRef(start ?? value);
  const [shown, setShown] = useState(start ?? value);
  useEffect(() => {
    if (!motion) {
      from.current = value;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShown(value);
      return;
    }
    const a = from.current;
    let raf = 0;
    let t0: number | null = null;
    const tick = (now: number) => {
      t0 ??= now;
      const p = Math.min(1, (now - t0) / duration);
      const v = a + (value - a) * (1 - (1 - p) ** 3);
      from.current = v;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, motion, duration]);
  return <>{format(shown)}</>;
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

/**
 * Renders both versions of a piece of copy; CSS shows the one for the current reading level.
 * Because the level is on <html> before the first paint, an expert link never flashes plain text.
 */
export function Txt({ c, as: Tag = "p", className }: { c: Copy; as?: "p" | "span" | "h1" | "h2" | "h3" | "li"; className?: string }) {
  if (c.simple === c.expert) return <Tag className={className}>{c.simple}</Tag>;
  return <Tag className={className}><span className="v-simple">{c.simple}</span><span className="v-expert">{c.expert}</span></Tag>;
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

/** Round axis ticks: a 1, 2, 2.5 or 5 step giving about `count` intervals that cover [lo, hi]. */
export function niceTicks(lo: number, hi: number, count = 5) {
  const raw = (hi - lo) / count || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(v => v >= raw * 0.999)!;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { ticks, domain: [start, end] as [number, number] };
}

/** For a dated series: the first date of every `step`-th calendar year, for evenly spaced year ticks. */
export function yearTicks(dates: string[], step: number) {
  return dates.filter((d, i) => i > 0 && d.slice(0, 4) !== dates[i - 1].slice(0, 4) && Number(d.slice(0, 4)) % step === 0);
}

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
      <strong className={`stat-value${tone ? ` tone-${tone}` : ""}`}><CountUp text={value} /></strong>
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
  // Expert readers get the numbers open; plain readers can open them on demand.
  const expert = useMode() === "expert";
  return (
    <details className="data-table" open={expert}>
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
