"use client";

import { useEffect, useRef, useState } from "react";
import type { SiteData, CurvePoint } from "@/lib/site-data";
import { useSeries } from "./series";
import { Chapter, LegendKey, monthYear, num, useInView, useMode, useMotion, useSize } from "./ui";


function curvePath(point: CurvePoint, x: (i: number) => number, y: (v: number) => number) {
  let d = "";
  let pen = false;
  point.yields.forEach((v, i) => {
    if (v == null) { pen = false; return; }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  return d;
}

/** Yields between two month-ends, for smooth playback. */
function between(a: CurvePoint, b: CurvePoint, f: number): CurvePoint {
  return { ...a, yields: a.yields.map((v, i) => { const w = b.yields[i]; return v == null || w == null ? (f < 0.5 ? v : w) : v + (w - v) * f; }) };
}

const SPEED = 14; // months per second while playing

/**
 * The month-by-month history arrives when the chapter nears the screen. Until then (and in the
 * server HTML) the chapter shows the latest curve, and its text, timeline and jump list come from
 * the summary in the page data, so nothing changes size when the history lands.
 */
export function Curve({ data }: { data: SiteData }) {
  const series = useSeries("curve");
  const months = series ?? [data.curve.latest];
  return <CurveBody key={months.length} data={data} months={months} />;
}

function CurveBody({ data, months }: { data: SiteData; months: CurvePoint[] }) {
  const mode = useMode();
  const motion = useMotion();
  const T = data.curve.timeline;
  const n = months.length;
  const ready = n === T.count;
  const [pos, setPos] = useState(n - 1); // fractional month index, so playback morphs smoothly
  const [playing, setPlaying] = useState(false);
  const posRef = useRef(n - 1);
  const played = useRef(false);
  const [panel, seen] = useInView<HTMLDivElement>(0.45);
  // Drawn at real pixel size so the labels stay readable on phones.
  const [box, size] = useSize<HTMLDivElement>();
  const W = size?.width ?? 1000;
  const narrow = W < 560;
  const H = narrow ? 300 : Math.round(Math.min(420, Math.max(320, W * 0.4)));
  const P = { l: narrow ? 38 : 52, r: narrow ? 14 : 24, t: 18, b: 46 };
  const SHORT_SET = ["1M", "1Y", "2Y", "5Y", "10Y", "20Y", "30Y"];
  const labelled = (i: number) => !narrow || SHORT_SET.includes(data.curve.tenors[i]);
  const go = (p: number) => { posRef.current = p; setPos(p); };

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      const dt = last == null ? 0 : (now - last) / 1000;
      last = now;
      const next = Math.min(n - 1, posRef.current + dt * SPEED);
      go(next);
      if (next >= n - 1) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, n]);

  // Plain English: the first time the chart is on screen, the years play by themselves. Expert: still.
  useEffect(() => {
    if (!motion) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPlaying(false);
      return;
    }
    if (seen && ready && !played.current) { played.current = true; go(0); setPlaying(true); }
  }, [motion, seen, ready]);

  const k = Math.floor(pos);
  const f = pos - k;
  const cur = months[k];
  const shape = f > 0 && k < n - 1 ? between(cur, months[k + 1], f) : cur;
  const pk = Math.max(0, pos - 12);
  const prevMonth = months[Math.floor(pk)];
  const prev = Math.floor(pk) < n - 1 ? between(prevMonth, months[Math.floor(pk) + 1], pk - Math.floor(pk)) : prevMonth;
  const at = ready ? pos : T.count - 1; // position on the full timeline

  const years = data.curve.tenorYears;
  const maxY = T.maxYield;
  const sx = (t: number) => Math.sqrt(t);
  const x = (i: number) => P.l + (sx(years[i]) - sx(years[0])) / (sx(years[years.length - 1]) - sx(years[0])) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - (v / maxY) * (H - P.t - P.b);
  const yTicks = Array.from({ length: maxY + 1 }, (_, t) => t);
  const line = curvePath(shape, x, y);
  const pts = shape.yields.map((v, i) => (v == null ? null : [x(i), y(v)] as const)).filter((p): p is readonly [number, number] => p != null);
  const area = pts.length ? `${line}L${pts[pts.length - 1][0].toFixed(1)},${y(0)}L${pts[0][0].toFixed(1)},${y(0)}Z` : "";

  // 2s10s timeline (from the summary, so it is drawn in the server HTML too)
  const TW = 640, TH = 90;
  const last = T.count - 1;
  const sMax = Math.max(...T.slope.map(Math.abs));
  const tx = (t: number) => (last > 0 ? t / last : 1) * TW;
  const ty = (v: number) => TH / 2 - (v / sMax) * (TH / 2 - 4);
  const slopeLine = T.slope.map((v, t) => `${t ? "L" : "M"}${tx(t).toFixed(1)},${ty(v).toFixed(1)}`).join("");
  const timeline = useRef<SVGSVGElement>(null);
  const seek = (clientX: number) => {
    if (!ready) return;
    const rect = timeline.current!.getBoundingClientRect();
    setPlaying(false);
    go(Math.max(0, Math.min(n - 1, Math.round(((clientX - rect.left) / rect.width) * (n - 1)))));
  };
  const step = (d: number) => { if (!ready) return; setPlaying(false); go(Math.max(0, Math.min(n - 1, Math.round(posRef.current) + d))); };

  return (
    <Chapter id="curve" n="10" title="The yield curve, month by month">
      <p className="lede">{mode === "expert"
        ? `Month-end U.S. Treasury par yields across ${data.curve.tenors.length} maturities, with the 10Y − 2Y slope, NBER recessions and the effective fed funds rate. The square-root maturity axis keeps the short end readable.`
        : `Each line shows what the U.S. government paid to borrow for one month up to 30 years. Normally longer loans pay more, so the line slopes up. When it slopes down (inverted), a recession has often followed. Watch ${Math.round(T.count / 12)} years go by.`}</p>
      <div className="panel" ref={panel}>
        <div className="chart-controls">
          <button type="button" className="button small primary" disabled={!ready} onClick={() => { if (posRef.current >= n - 1) go(0); setPlaying(p => !p); }}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
          <input aria-label="Choose a month" className="scrub" type="range" min={0} max={last} value={Math.round(at)} disabled={!ready} onChange={e => { setPlaying(false); go(Number(e.target.value)); }} />
          <strong className="curve-date">{monthYear(cur.date)}</strong>
          <span className="curve-badges">
            {cur.inverted && <span className="badge warn">Inverted</span>}
            {cur.recession && <span className="badge">Recession</span>}
          </span>
        </div>
        <div className="chip-row moments" aria-label="Jump to a moment">
          {T.moments.map(m => <button key={m.label} type="button" className="chip" disabled={!ready} aria-pressed={Math.round(at) === m.at && !playing} onClick={() => { setPlaying(false); go(m.at); }}>{m.label}</button>)}
        </div>
        <LegendKey items={[{ label: monthYear(cur.date), color: cur.inverted ? "var(--div-neg)" : "var(--series-1)" }, { label: ready ? `A year earlier (${monthYear(prevMonth.date)})` : "A year earlier", color: "var(--text-tertiary)", dashed: true }]} />
        <div ref={box} className="curve-box" style={size ? undefined : { height: 360 }}>
        {size && <svg className={`curve-svg${cur.inverted ? " inverted" : ""}`} width={W} height={H} role="img" aria-label={`Yield curve in ${monthYear(cur.date)}: ${data.curve.tenors.map((t, i) => `${t} ${cur.yields[i] == null ? "n/a" : `${cur.yields[i]!.toFixed(2)}%`}`).join(", ")}`}>
          {yTicks.map(t => <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="gridline" /><text x={P.l - 8} y={y(t) + 4} textAnchor="end" className="axis-text">{t}%</text></g>)}
          {data.curve.tenors.map((t, i) => labelled(i) && <text key={t} x={x(i)} y={H - P.b + 18} textAnchor="middle" className="axis-text">{t}</text>)}
          <text x={(W + P.l) / 2} y={H - 4} textAnchor="middle" className="axis-title">Length of the loan</text>
          <path d={area} className="curve-area" />
          {ready && <path d={curvePath(prev, x, y)} className="curve-prev" />}
          <path d={line} className="curve-now" />
          {shape.yields.map((v, i) => v != null && (
            <g key={i}>
              <circle cx={x(i)} cy={y(v)} r={4} className="curve-dot"><title>{`${data.curve.tenors[i]}: ${v.toFixed(2)}%`}</title></circle>
              {mode === "expert" && labelled(i) && <text x={x(i)} y={y(v) - 10} textAnchor="middle" className="curve-value">{v.toFixed(2)}</text>}
            </g>
          ))}
        </svg>}
        </div>
        <div className="curve-facts">
          <span>10Y − 2Y: <strong>{cur.slope_2s10s == null ? "—" : `${num(cur.slope_2s10s)} pts`}</strong></span>
          <span>Fed funds: <strong>{cur.fed_funds == null ? <small>not yet published</small> : `${cur.fed_funds.toFixed(2)}%`}</strong></span>
          <span>2Y: <strong>{cur.yields[4] == null ? "—" : `${cur.yields[4]!.toFixed(2)}%`}</strong></span>
          <span>10Y: <strong>{cur.yields[8] == null ? "—" : `${cur.yields[8]!.toFixed(2)}%`}</strong></span>
        </div>
        <span className="stat-label">Slope (10-year minus 2-year) over time · shaded: recessions · click to jump</span>
        <svg ref={timeline} className="timeline" viewBox={`0 0 ${TW} ${TH}`} preserveAspectRatio="none" role="slider" tabIndex={0}
          aria-label="Timeline" aria-valuemin={0} aria-valuemax={last} aria-valuenow={Math.round(at)} aria-valuetext={monthYear(cur.date)} aria-disabled={!ready}
          onPointerDown={e => seek(e.clientX)} onPointerMove={e => { if (e.buttons) seek(e.clientX); }}
          onKeyDown={e => { if (e.key === "ArrowRight") step(e.shiftKey ? 12 : 1); if (e.key === "ArrowLeft") step(e.shiftKey ? -12 : -1); }}>
          {T.recessions.map(([a, b]) => <rect key={a} x={tx(a)} y={0} width={tx(b) - tx(a) + TW / T.count + 0.5} height={TH} className="recession" />)}
          <line x1={0} x2={TW} y1={ty(0)} y2={ty(0)} className="zero" />
          <path d={slopeLine} className="slope-line" />
          <line x1={tx(at)} x2={tx(at)} y1={0} y2={TH} className="cursor" />
        </svg>
        <div className="timeline-ends"><span>{monthYear(T.first)}</span><span>{monthYear(T.last)}</span></div>
      </div>
    </Chapter>
  );
}
