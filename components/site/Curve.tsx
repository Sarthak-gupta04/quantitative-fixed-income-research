"use client";

import { useEffect, useRef, useState } from "react";
import type { SiteData, CurvePoint } from "@/lib/site-data";
import { Chapter, LegendKey, monthYear, num, useMode } from "./ui";

const W = 1000, H = 420, P = { l: 52, r: 24, t: 16, b: 46 };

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

export function Curve({ data }: { data: SiteData }) {
  const mode = useMode();
  const months = data.curve.monthly;
  const n = months.length;
  const [idx, setIdx] = useState(n - 1);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!playing) return;
    timer.current = window.setInterval(() => {
      setIdx(k => {
        if (k >= n - 1) { setPlaying(false); return k; }
        return k + 1;
      });
    }, 70);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [playing, n]);

  const years = data.curve.tenorYears;
  const maxY = Math.ceil(Math.max(...months.flatMap(m => m.yields.filter((v): v is number => v != null))));
  const sx = (t: number) => Math.sqrt(t);
  const x = (i: number) => P.l + (sx(years[i]) - sx(years[0])) / (sx(years[years.length - 1]) - sx(years[0])) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - (v / maxY) * (H - P.t - P.b);
  const cur = months[idx];
  const prev = months[Math.max(0, idx - 12)];
  const yTicks = Array.from({ length: maxY + 1 }, (_, k) => k).filter(k => k % 1 === 0);

  // 2s10s timeline
  const TW = 640, TH = 90;
  const slopes = months.map(m => m.slope_2s10s ?? 0);
  const sMax = Math.max(...slopes.map(Math.abs));
  const tx = (k: number) => (k / (n - 1)) * TW;
  const ty = (v: number) => TH / 2 - (v / sMax) * (TH / 2 - 4);
  const line = slopes.map((v, k) => `${k ? "L" : "M"}${tx(k).toFixed(1)},${ty(v).toFixed(1)}`).join("");
  const timeline = useRef<SVGSVGElement>(null);
  const seek = (clientX: number) => {
    const rect = timeline.current!.getBoundingClientRect();
    setPlaying(false);
    setIdx(Math.max(0, Math.min(n - 1, Math.round(((clientX - rect.left) / rect.width) * (n - 1)))));
  };

  return (
    <Chapter id="curve" n="09" title="The yield curve, month by month">
      <p className="lede">{mode === "expert"
        ? `Month-end U.S. Treasury par yields across ${data.curve.tenors.length} maturities, with the 10Y − 2Y slope, NBER recessions and the effective fed funds rate. The square-root maturity axis keeps the short end readable.`
        : `Each line shows what the U.S. government paid to borrow for one month up to 30 years. Normally longer loans pay more, so the line slopes up. When it slopes down (inverted), a recession has often followed. Press play and watch ${Math.round(n / 12)} years go by.`}</p>
      <div className="panel">
        <div className="chart-controls">
          <button type="button" className="button small primary" onClick={() => { if (idx >= n - 1) setIdx(0); setPlaying(p => !p); }}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
          <input aria-label="Choose a month" className="scrub" type="range" min={0} max={n - 1} value={idx} onChange={e => { setPlaying(false); setIdx(Number(e.target.value)); }} />
          <strong className="curve-date">{monthYear(cur.date)}</strong>
          {cur.inverted && <span className="badge warn">Inverted</span>}
          {cur.recession && <span className="badge">Recession</span>}
        </div>
        <LegendKey items={[{ label: monthYear(cur.date), color: "var(--series-1)" }, { label: `A year earlier (${monthYear(prev.date)})`, color: "var(--text-tertiary)", dashed: true }]} />
        <svg className="curve-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Yield curve in ${monthYear(cur.date)}: ${data.curve.tenors.map((t, i) => `${t} ${cur.yields[i] == null ? "n/a" : `${cur.yields[i]!.toFixed(2)}%`}`).join(", ")}`}>
          {yTicks.map(t => <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="gridline" /><text x={P.l - 8} y={y(t) + 4} textAnchor="end" className="axis-text">{t}%</text></g>)}
          {data.curve.tenors.map((t, i) => <text key={t} x={x(i)} y={H - P.b + 18} textAnchor="middle" className="axis-text">{t}</text>)}
          <text x={(W + P.l) / 2} y={H - 4} textAnchor="middle" className="axis-title">Length of the loan</text>
          <path d={curvePath(prev, x, y)} className="curve-prev" />
          <path d={curvePath(cur, x, y)} className="curve-now" />
          {cur.yields.map((v, i) => v != null && <circle key={i} cx={x(i)} cy={y(v)} r={4} className="curve-dot"><title>{`${data.curve.tenors[i]}: ${v.toFixed(2)}%`}</title></circle>)}
        </svg>
        <div className="curve-facts">
          <span>10Y − 2Y: <strong>{cur.slope_2s10s == null ? "—" : `${num(cur.slope_2s10s)} pts`}</strong></span>
          <span>Fed funds: <strong>{cur.fed_funds == null ? "—" : `${cur.fed_funds.toFixed(2)}%`}</strong></span>
          <span>2Y: <strong>{cur.yields[4] == null ? "—" : `${cur.yields[4]!.toFixed(2)}%`}</strong></span>
          <span>10Y: <strong>{cur.yields[8] == null ? "—" : `${cur.yields[8]!.toFixed(2)}%`}</strong></span>
        </div>
        <span className="stat-label">Slope (10-year minus 2-year) over time · shaded: recessions · click to jump</span>
        <svg ref={timeline} className="timeline" viewBox={`0 0 ${TW} ${TH}`} preserveAspectRatio="none" role="slider" tabIndex={0}
          aria-label="Timeline" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={idx} aria-valuetext={monthYear(cur.date)}
          onPointerDown={e => seek(e.clientX)} onPointerMove={e => { if (e.buttons) seek(e.clientX); }}
          onKeyDown={e => { if (e.key === "ArrowRight") setIdx(k => Math.min(n - 1, k + 1)); if (e.key === "ArrowLeft") setIdx(k => Math.max(0, k - 1)); }}>
          {months.map((m, k) => m.recession && <rect key={k} x={tx(k)} y={0} width={TW / n + 0.5} height={TH} className="recession" />)}
          <line x1={0} x2={TW} y1={ty(0)} y2={ty(0)} className="zero" />
          <path d={line} className="slope-line" />
          <line x1={tx(idx)} x2={tx(idx)} y1={0} y2={TH} className="cursor" />
        </svg>
        <div className="timeline-ends"><span>{monthYear(months[0].date)}</span><span>{monthYear(months[n - 1].date)}</span></div>
      </div>
    </Chapter>
  );
}
