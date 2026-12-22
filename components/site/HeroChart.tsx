"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SiteData } from "@/lib/site-data";
import { TipBody, monthYear, spct, usd, useMotion, useSize } from "./ui";

const KEYS = ["strategy", "agg", "shy"] as const;
type Key = (typeof KEYS)[number];
const NAME: Record<Key, string> = { strategy: "The rule", agg: "Bond market", shy: "Short bonds only" };
const COLOR: Record<Key, string> = { strategy: "var(--series-1)", agg: "var(--series-2)", shy: "var(--compare)" };
const WIDTH: Record<Key, number> = { strategy: 3, agg: 2, shy: 2 };

const DURATION = 2800;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Spread label centres apart by at least `gap`, keeping them inside [lo, hi]. */
function spread(items: { key: Key; y: number }[], gap: number, lo: number, hi: number) {
  const sorted = [...items].sort((a, b) => a.y - b.y).map(d => ({ ...d }));
  for (let i = 1; i < sorted.length; i++) sorted[i].y = Math.max(sorted[i].y, sorted[i - 1].y + gap);
  const overflow = sorted[sorted.length - 1].y - hi;
  if (overflow > 0) sorted.forEach(d => { d.y -= overflow; });
  for (let i = sorted.length - 2; i >= 0; i--) sorted[i].y = Math.min(sorted[i].y, sorted[i + 1].y - gap);
  if (sorted[0].y < lo) { const shift = lo - sorted[0].y; sorted.forEach(d => { d.y += shift; }); }
  return new Map(sorted.map(d => [d.key, d.y]));
}

/**
 * The lead graphic: $10,000 in the rule, the bond market and short bonds since the end of 2003.
 * Draws itself the first time it is seen in Plain English (static in Expert or under reduced motion),
 * then works as a crosshair chart.
 */
export function HeroChart({ data }: { data: SiteData }) {
  const { dates, series } = data.alternatives;
  const n = dates.length;
  const values = useMemo(() => Object.fromEntries(KEYS.map(k => [k, series.find(s => s.key === k)!.growth])) as Record<Key, number[]>, [series]);
  const ep2022 = data.episodes.find(e => e.id === "2022")!;
  const i22a = Math.max(0, dates.findIndex(d => d >= "2022-01-01") - 1);
  const i22b = dates.reduce((last, d, i) => (d.startsWith("2022") ? i : last), i22a);

  const [box, size] = useSize<HTMLDivElement>();
  const motion = useMotion();
  const [progress, setProgress] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const started = useRef(false);
  const frame = useRef<number | null>(null);

  const w = size?.width ?? 0, h = size?.height ?? 0;
  const narrow = w < 560;
  const M = { t: 30, r: narrow ? 104 : 168, b: 30, l: narrow ? 40 : 48 };
  // A box narrower than the margins (0 wide before layout, or while hidden) has no plot area: wait.
  const drawable = !!size && w > M.l + M.r + 40 && h > M.t + M.b + 40;

  // Draw once, the first time at least a third of the chart is on screen.
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new IntersectionObserver(entries => { if (entries[0].isIntersecting) { setSeen(true); observer.disconnect(); } }, { threshold: 0.35 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [box]);

  useEffect(() => {
    if (!drawable || !seen) return;
    if (!motion) {
      // Expert mode and reduced motion: the finished chart, at once (also ends a draw in progress).
      if (frame.current) cancelAnimationFrame(frame.current);
      started.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setProgress(1);
      return;
    }
    if (started.current) return;
    started.current = true;
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now + 150;
      const t = Math.min(1, Math.max(0, (now - start) / DURATION));
      setProgress(ease(t));
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [drawable, seen, motion]);
  useEffect(() => () => { if (frame.current) cancelAnimationFrame(frame.current); }, []);

  const finish = () => { if (frame.current) cancelAnimationFrame(frame.current); setProgress(1); };

  const lo = Math.floor(Math.min(...KEYS.flatMap(k => values[k])) / 1000) * 1000;
  const hi = Math.ceil(Math.max(...KEYS.flatMap(k => values[k])) / 2000) * 2000;
  const x = (i: number) => M.l + (i / (n - 1)) * (w - M.l - M.r);
  const y = (v: number) => M.t + (1 - (v - lo) / (hi - lo)) * (h - M.t - M.b);
  const paths = useMemo(() => {
    if (!drawable) return null;
    return Object.fromEntries(KEYS.map(k => [k, values[k].map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")])) as Record<Key, string>;
    // x and y depend only on size and the data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawable, size, values]);

  if (!drawable || !paths) return <div className="hero-chart" ref={box} aria-hidden="true" />;

  const head = progress * (n - 1);
  const at = (k: Key, idx: number) => { const a = Math.floor(idx), b = Math.min(n - 1, a + 1), f = idx - a; return values[k][a] * (1 - f) + values[k][b] * f; };
  const done = progress >= 1;
  const cursor = hover ?? (done || progress === 0 ? null : head);
  // Labels ride the line ends while the chart draws, then rest at the right edge.
  const ys = spread(KEYS.map(k => ({ key: k, y: y(at(k, head)) })), narrow ? 30 : 34, M.t + 6, h - M.b - 14);
  const first = Math.ceil(lo / 2000) * 2000;
  const ticks = Array.from({ length: Math.floor((hi - first) / 2000) + 1 }, (_, i) => first + i * 2000);
  const yearStep = narrow ? 6 : 3;
  const years = dates.map((d, i) => ({ d, i })).filter(({ d, i }) => d.slice(5, 7) === "12" && i < n - 6 && (Number(d.slice(0, 4)) + 1) % yearStep === 0
    && (cursor == null || Math.abs(x(i) - x(cursor)) > 44));
  const show22 = head >= i22a;
  // The 2022 note sits in the empty space under the lines, above the $10,000 baseline.
  const noteY = y(lo + (hi - lo) * 0.2);
  const tipLeft = hover != null && x(hover) > w - M.r - 200;
  const onMove = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    const i = Math.round(((clientX - rect.left - M.l) / (w - M.l - M.r)) * (n - 1));
    if (!done) finish();
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  return (
    <div className="hero-chart" ref={box}>
      <svg width={w} height={h} role="group" aria-label={`Value of $10,000 invested at the end of 2003, monthly to ${monthYear(dates[n - 1])}. The rule ${usd(values.strategy[n - 1])}, the bond market ${usd(values.agg[n - 1])}, short bonds only ${usd(values.shy[n - 1])}. Use the arrow keys to read any month.`}
        tabIndex={0} className="hero-svg"
        onPointerMove={e => onMove(e.clientX)} onPointerDown={e => onMove(e.clientX)} onPointerLeave={() => setHover(null)}
        onKeyDown={e => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
          e.preventDefault();
          if (!done) finish();
          const cur = hover ?? n - 1;
          setHover(e.key === "Home" ? 0 : e.key === "End" ? n - 1 : Math.max(0, Math.min(n - 1, cur + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 12 : 1))));
        }}
        onBlur={() => setHover(null)}>
        <defs>
          <clipPath id="hero-reveal"><rect x={0} y={0} width={Math.max(0, x(head) + 2)} height={h} /></clipPath>
        </defs>

        {/* 2022: the bond crash */}
        <g className={`hero-2022${show22 ? " on" : ""}`}>
          <rect x={x(i22a)} y={M.t - 8} width={x(i22b) - x(i22a)} height={h - M.t - M.b + 8} className="band" />
          <text x={(x(i22a) + x(i22b)) / 2} y={M.t - 14} textAnchor="middle" className="band-label">2022</text>
          {!narrow && <>
            <text x={x(i22a) - 10} y={noteY} textAnchor="end" className="note strong">2022: the bond crash</text>
            <text x={x(i22a) - 10} y={noteY + 17} textAnchor="end" className="note">{`Bond market ${spct(ep2022.returns.agg, 1)} · the rule ${spct(ep2022.returns.strategy, 1)}`}</text>
          </>}
        </g>

        {ticks.map(t => (
          <g key={t}>
            <line x1={M.l} x2={w - M.r + (narrow ? 0 : 8)} y1={y(t)} y2={y(t)} className={t === 10000 ? "baseline" : "gridline"} />
            <text x={M.l - 8} y={y(t) + 4} textAnchor="end" className="axis-text">{`$${t / 1000}k`}</text>
          </g>
        ))}
        {years.map(({ d, i }) => <text key={d} x={x(i)} y={h - M.b + 20} textAnchor="middle" className="axis-text">{Number(d.slice(0, 4)) + 1}</text>)}

        <g clipPath="url(#hero-reveal)">
          {KEYS.slice().reverse().map(k => <path key={k} d={paths[k]} fill="none" stroke={COLOR[k]} strokeWidth={WIDTH[k]} strokeLinejoin="round" strokeLinecap="round" />)}
        </g>

        {cursor != null && (
          <g className="hero-cursor" aria-hidden="true">
            <line x1={x(cursor)} x2={x(cursor)} y1={M.t - 8} y2={h - M.b} />
            <text x={x(cursor)} y={h - M.b + 20} textAnchor="middle" className="cursor-date">{monthYear(dates[Math.round(cursor)])}</text>
            {hover != null && KEYS.map(k => <circle key={k} cx={x(hover)} cy={y(values[k][hover])} r={k === "strategy" ? 5 : 4} fill={COLOR[k]} stroke="var(--surface-0)" strokeWidth={2} />)}
          </g>
        )}

        {KEYS.map(k => {
          const lx = x(head) + 10;
          const ly = ys.get(k)!;
          return (
            <g key={k} className={`hero-label${hover != null ? " quiet" : ""}`} aria-hidden="true">
              <circle cx={x(head)} cy={y(at(k, head))} r={k === "strategy" ? 5 : 4} fill={COLOR[k]} stroke="var(--surface-0)" strokeWidth={2} />
              <text x={lx} y={ly - 2} className={`label-name${k === "strategy" ? " strong" : ""}`}>{NAME[k]}</text>
              <text x={lx} y={ly + 14} className="label-value">{usd(at(k, head))}</text>
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="hero-tip" style={{ left: tipLeft ? undefined : x(hover) + 14, right: tipLeft ? w - x(hover) + 14 : undefined, top: M.t }} aria-hidden="true">
          <TipBody title={monthYear(dates[hover])} rows={[...KEYS].sort((a, b) => values[b][hover] - values[a][hover]).map(k => ({ name: NAME[k], value: usd(values[k][hover]), color: COLOR[k] }))} />
        </div>
      )}
      <p className="sr-only" aria-live="polite">{hover != null ? `${monthYear(dates[hover])}: ${KEYS.map(k => `${NAME[k]} ${usd(values[k][hover])}`).join(", ")}` : ""}</p>
    </div>
  );
}
