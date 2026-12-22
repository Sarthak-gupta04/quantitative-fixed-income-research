"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { LIVE_EVENT } from "./Defer";
import type { FigureSpec } from "./LineFigure";

export type Copy = { simple: string; expert: string };
export type Mode = "simple" | "expert";

// ---------------------------------------------------------------------------
// Reading level. The site has two pages for two readers:
//   / (the story): everyday words, and charts that draw, count and demo themselves.
//   /technical (the report): exact figures, methods and tests, open tables, and no motion.
// The page sets the level with <ModeProvider>, so the server renders the right version of every
// passage. <html data-mode> mirrors it (set before the first paint by the head script) for the
// CSS that switches motion and the .only-plain / .only-expert blocks.
// ---------------------------------------------------------------------------
type Level = { mode: Mode; numbers?: Record<string, string>; titles?: Record<string, string> };
const LevelContext = createContext<Level>({ mode: "simple" });

/**
 * Puts a chapter at the top of the screen and keeps it there for a moment. Chapters off screen are
 * not laid out until they are near (content-visibility on .chapter) and are rebuilt as they come
 * into view (Defer), so the chapters above a target change height just after a jump. Each frame
 * for 1.2 s the target is put back if it has moved, until the reader scrolls, touches or presses a key.
 */
function settleOn(id: string) {
  let raf = 0;
  let done = false;
  const stop = () => {
    done = true;
    cancelAnimationFrame(raf);
    window.removeEventListener("wheel", stop);
    window.removeEventListener("touchstart", stop);
    window.removeEventListener("keydown", stop);
  };
  window.addEventListener("wheel", stop, { passive: true });
  window.addEventListener("touchstart", stop, { passive: true });
  window.addEventListener("keydown", stop);
  const place = () => {
    const el = document.getElementById(id);
    if (!el) return null;
    el.scrollIntoView({ block: "start", behavior: "instant" });
    return el.getBoundingClientRect().top;
  };
  let want = place();
  const until = performance.now() + 1200;
  const check = (now: number) => {
    if (done) return;
    const el = document.getElementById(id);
    if (el && want != null && Math.abs(el.getBoundingClientRect().top - want) > 1) want = place();
    if (now < until) raf = requestAnimationFrame(check);
    else stop();
  };
  raf = requestAnimationFrame(check);
  return stop;
}

export function ModeProvider({ mode, numbers, titles, children }: Level & { children: ReactNode }) {
  useEffect(() => { document.documentElement.dataset.mode = mode; }, [mode]);
  useEffect(() => {
    // Arriving from a "Go deeper" link (/technical#worth): settle on the target (see settleOn).
    const id = window.location.hash ? decodeURIComponent(window.location.hash.slice(1)) : "";
    const stopFirst = id && document.getElementById(id) ? settleOn(id) : () => {};
    // Links within the page (the top bar, the report's contents) jump the same way, not by the
    // browser's smooth scroll, which aims at where the target was before the chapters it passes
    // were drawn.
    let stop = () => {};
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
      const to = link ? decodeURIComponent(link.getAttribute("href")!.slice(1)) : "";
      if (!to || !document.getElementById(to)) return;
      e.preventDefault();
      if (window.location.hash !== `#${to}`) window.history.pushState(null, "", `#${to}`);
      stop();
      stop = settleOn(to);
    };
    // Back and Forward between chapters: the saved scroll position predates chapters drawn since.
    const onPop = () => {
      const to = decodeURIComponent(window.location.hash.slice(1));
      if (!to || !document.getElementById(to)) return;
      stop();
      stop = settleOn(to);
    };
    document.addEventListener("click", onClick);
    window.addEventListener("popstate", onPop);
    return () => { stopFirst(); stop(); document.removeEventListener("click", onClick); window.removeEventListener("popstate", onPop); };
  }, []);
  return <LevelContext.Provider value={{ mode, numbers, titles }}>{children}</LevelContext.Provider>;
}

export const useMode = (): Mode => useContext(LevelContext).mode;

/** Where each story chapter continues in the technical report. Chapters not listed have no technical version. */

export { ThemeToggle } from "../ThemeToggle";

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
    // What is on screen (or above it) shows at once; the rest fades up on arrival. Chapters are
    // rendered again when they come near (Defer), so each is enrolled once more when it does.
    // Measured chapter by chapter: reading the position of anything inside a chapter that is off
    // screen would force the browser to lay out content it skips (content-visibility on .chapter).
    const enrol = (scope: ParentNode) => {
      const fold = window.innerHeight * 0.92;
      const chapters = scope instanceof HTMLElement && scope.matches(".chapter") ? [scope] : Array.from(scope.querySelectorAll<HTMLElement>(".chapter"));
      const groups: HTMLElement[][] = chapters.map(c => Array.from(c.querySelectorAll<HTMLElement>(REVEAL)));
      groups.forEach((targets, i) => {
        const below = chapters[i].getBoundingClientRect().top >= fold;
        targets.forEach(el => {
          el.setAttribute("data-reveal", "");
          if (!below && el.getBoundingClientRect().top < fold) el.classList.add("is-in");
          else observer.observe(el);
        });
      });
    };
    enrol(document);
    root.classList.add("reveal-on");
    const onLive = (e: Event) => enrol(e.target as HTMLElement);  // the Defer wrapper of one chapter
    document.addEventListener(LIVE_EVENT, onLive);
    return () => { observer.disconnect(); document.removeEventListener(LIVE_EVENT, onLive); };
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
export function useInView<T extends Element>(threshold = 0.35, rootMargin = "0px") {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setSeen(true); observer.disconnect(); }
    }, { threshold, rootMargin });
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold, rootMargin, seen]);
  return [ref, seen] as const;
}

/** Mounts its children once they come within about a screen of the viewport, then keeps them.
 *  Charts further down cost nothing while the page loads, and Plain mode's line drawing plays
 *  where the reader can see it. The wrapper fills its parent, which sets the height. */
export function NearView({ children }: { children: ReactNode }) {
  const [ref, near] = useInView<HTMLDivElement>(0, "600px 0px");
  return <div ref={ref} style={{ width: "100%", height: "100%" }}>{near ? children : null}</div>;
}

const LineFigure = dynamic(() => import("./LineFigure"), { ssr: false, loading: () => null });

/** A line chart (see LineFigure). The chart library loads with the first one to near the screen. */
export function Figure({ spec }: { spec: FigureSpec }) {
  return <NearView><LineFigure spec={spec} /></NearView>;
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

/** Renders the version of a piece of copy for this page's reading level. */
export function Txt({ c, as: Tag = "p", className }: { c: Copy; as?: "p" | "span" | "h1" | "h2" | "h3" | "li"; className?: string }) {
  return <Tag className={className}>{c[useMode()]}</Tag>;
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
  evidence: "Luck or skill?", history: "Since 1962", game: "Play", curve: "Yield curve", lab: "Lab", now: "Today", research: "Research", sources: "Sources",
};

/** What the technical report adds to each story chapter: the text of its "go deeper" link. */
const DEEPER: Record<string, string> = {
  bonds: "the three funds' durations and rate sensitivity",
  rule: "the rule as formulas, and how look-ahead is ruled out",
  race: "full results net of costs, with Sharpe ratios",
  crises: "exact dates, yield moves and holdings in each episode",
  worth: "bootstrap intervals, and the carry and duration tests",
  honesty: "inflation, Sharpe and the calendar-year record",
  evidence: "Deflated Sharpe, the overfitting test, every trading day and every setting",
  history: "rate eras, the six rate shocks, duration and trading costs",
  now: "exact weights and the live record month by month",
  lab: "how the browser engine is checked against the research code",
};

export function Chapter({ id, n, title, children }: { id: string; n?: string; title: string; children: ReactNode }) {
  const { mode, numbers, titles } = useContext(LevelContext);
  const number = numbers ? numbers[id] : n;
  const heading = titles?.[id] ?? title;
  // In the story, a chapter that the technical report covers ends with a link to its version there.
  const deeper = mode === "simple" ? DEEPER[id] : undefined;
  return (
    <section id={id} className="chapter" aria-labelledby={`${id}-title`} data-chapter={number} data-label={CHAPTER_LABEL[id] ?? heading}>
      <div className="wrap">
        <header className="chapter-head">
          <p className="kicker">{number && <span className="chapter-n">{number}</span>}<span>{CHAPTER_LABEL[id] ?? ""}</span></p>
          <h2 id={`${id}-title`}>{heading}</h2>
        </header>
        {children}
        {deeper && (
          <p className="deeper">
            <a href={`/technical#${id}`}><span className="deeper-tag">In the technical report</span>{deeper}{"\u00a0"}<span aria-hidden="true">→</span></a>
          </p>
        )}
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
      <div className="table-scroll" tabIndex={0} role="region" aria-label={caption}>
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
