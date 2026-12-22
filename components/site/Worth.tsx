"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { SiteData, AltSeries } from "@/lib/site-data";
import { Chapter, COLOR, DataTable, Figure, LegendKey, longDate, monthYear, num, pct, spct, TipBody, Txt, usd, usdK, useInView, useMode, useMotion, useSize, yearTicks } from "./ui";

const POINT_TO_ALT: Record<string, string | null> = { shy: "shy", static: "static_mix", filter: "inverse_vol", duration: null, carry: null, uncertain: null };
/** The story keeps the findings a general reader needs; the technical report shows them all. */
const STORY_POINTS = new Set(["shy", "filter", "duration", "carry", "uncertain"]);
const altColor = (key: string) => (key === "strategy" ? COLOR.strategy : key === "agg" ? COLOR.agg : "var(--compare)");

type Box = { x0: number; x1: number; y0: number; y1: number };
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Greedy direct-label placement: try positions around each dot, keep the first that collides with nothing. */
function placeLabels(series: AltSeries[], x: (v: number) => number, y: (v: number) => number, width: number, bottom: number, text: (s: AltSeries) => string) {
  const dots: Box[] = series.map(s => ({ x0: x(s.mdd) - 9, x1: x(s.mdd) + 9, y0: y(s.cagr) - 9, y1: y(s.cagr) + 9 }));
  const placed: Box[] = [];
  const out = new Map<string, { x: number; y: number; anchor: "start" | "end" | "middle" }>();
  const ordered = [...series].sort((a, b) => (a.key === "strategy" ? -1 : b.key === "strategy" ? 1 : 0));
  for (const s of ordered) {
    const cx = x(s.mdd), cy = y(s.cagr);
    const w = text(s).length * (s.key === "strategy" ? 7.2 : 6.6), h = 14;
    const candidates: { x: number; y: number; anchor: "start" | "end" | "middle" }[] = [
      { x: cx + 12, y: cy + 4, anchor: "start" }, { x: cx - 12, y: cy + 4, anchor: "end" },
      { x: cx, y: cy - 13, anchor: "middle" }, { x: cx, y: cy + 22, anchor: "middle" },
      { x: cx + 10, y: cy - 10, anchor: "start" }, { x: cx + 10, y: cy + 19, anchor: "start" },
      { x: cx - 10, y: cy - 10, anchor: "end" }, { x: cx - 10, y: cy + 19, anchor: "end" },
      { x: cx, y: cy - 28, anchor: "middle" }, { x: cx, y: cy + 37, anchor: "middle" },
    ];
    const boxOf = (c: (typeof candidates)[number]): Box => {
      const x0 = c.anchor === "start" ? c.x : c.anchor === "end" ? c.x - w : c.x - w / 2;
      return { x0, x1: x0 + w, y0: c.y - h + 3, y1: c.y + 3 };
    };
    const fits = (b: Box) => b.x0 >= 0 && b.x1 <= width && b.y0 >= 0 && b.y1 <= bottom
      && !placed.some(p => overlaps(p, b)) && !dots.some((d, i) => series[i].key !== s.key && overlaps(d, b));
    const choice = candidates.find(c => fits(boxOf(c))) ?? candidates[0];
    placed.push(boxOf(choice));
    out.set(s.key, choice);
  }
  return out;
}

/** Risk/return map: worst fall (x) vs yearly growth (y). One dot per approach, labelled directly. Drawn at real pixel size. */
function RiskMap({ series, selected, onSelect }: { series: AltSeries[]; selected: string; onSelect: (k: string) => void }) {
  const [box, size] = useSize<HTMLDivElement>();
  const [view, seen] = useInView<HTMLElement>(0.4);
  const motion = useMotion();
  const [hover, setHover] = useState<string | null>(null);
  const W = size?.width ?? 0;
  const narrow = W < 480;
  const H = narrow ? Math.round(W * 0.92) : Math.max(300, Math.min(380, Math.round(W * 0.58)));
  const P = { l: narrow ? 46 : 56, r: 14, t: 16, b: 44 };
  const text = (s: AltSeries) => (narrow ? s.label.replace(/ \(.*\)$/, "") : s.label);
  const xMin = Math.floor(Math.min(...series.map(s => s.mdd)) * 20) / 20 - 0.02; // most negative
  const yLo = Math.floor(Math.min(...series.map(s => s.cagr)) * 200) / 200 - 0.0025;
  const yHi = Math.ceil(Math.max(...series.map(s => s.cagr)) * 200) / 200 + 0.0025;
  const x = (v: number) => P.l + ((v - xMin) / (0 - xMin)) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - ((v - yLo) / (yHi - yLo)) * (H - P.t - P.b);
  const xTicks = Array.from({ length: Math.round(-xMin / 0.05) + 1 }, (_, i) => -i * 0.05).filter(v => v >= xMin);
  const yTicks = Array.from({ length: Math.round((yHi - yLo) / 0.005) + 1 }, (_, i) => yLo + i * 0.005);
  const shown = series.find(s => s.key === (hover ?? selected));
  const labels = size ? placeLabels(series, x, y, W, H - P.b, text) : null;
  // Plain English: the dots arrive one by one, the rule last, when the map is first seen.
  const order = [...series].sort((a, b) => (a.key === "strategy" ? 1 : b.key === "strategy" ? -1 : a.mdd - b.mdd)).map(s => s.key);
  return (
    <figure className={`riskmap${seen || !motion ? " in" : ""}`} ref={view}>
      <div ref={box} className="riskmap-box" style={size ? undefined : { height: 320 }}>
        {size && labels && (
          <svg width={W} height={H} role="group" aria-label="Yearly growth against worst fall for each approach">
            {yTicks.map(t => <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="gridline" /><text x={P.l - 8} y={y(t) + 4} textAnchor="end" className="axis-text">{pct(t, 1)}</text></g>)}
            {xTicks.map(t => <text key={t} x={x(t)} y={H - P.b + 18} textAnchor="middle" className="axis-text">{pct(t, 0)}</text>)}
            <text x={(W + P.l) / 2} y={H - 6} textAnchor="middle" className="axis-title">{narrow ? "Worst fall (left = deeper)" : "Worst fall from a peak (further left = deeper)"}</text>
            <text x={12} y={(H - P.b) / 2} textAnchor="middle" className="axis-title" transform={`rotate(-90 12 ${(H - P.b) / 2})`}>Growth per year</text>
            {series.map(s => {
              const active = s.key === selected || s.key === hover;
              const lab = labels.get(s.key)!;
              return (
                <g key={s.key} className={`riskdot${active ? " active" : ""}${s.key === "strategy" ? " rule" : ""}`} tabIndex={0} role="button" aria-pressed={s.key === selected}
                  style={{ "--i": order.indexOf(s.key), "--cx": `${x(s.mdd)}px`, "--cy": `${y(s.cagr)}px` } as CSSProperties}
                  aria-label={`${s.label}: ${pct(s.cagr, 2)} a year, worst fall ${pct(s.mdd, 1)}${s.hindsight ? ", uses hindsight" : ""}`}
                  onClick={() => onSelect(s.key)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(s.key); } }}
                  onPointerEnter={() => setHover(s.key)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(s.key)} onBlur={() => setHover(null)}>
                  <circle cx={x(s.mdd)} cy={y(s.cagr)} r={16} fill="transparent" />
                  {s.key === "strategy" && <circle cx={x(s.mdd)} cy={y(s.cagr)} r={8} className="pulse" />}
                  <circle cx={x(s.mdd)} cy={y(s.cagr)} r={s.key === "strategy" ? 8 : 6} fill={s.hindsight ? "var(--surface-0)" : altColor(s.key)} stroke={altColor(s.key)} strokeWidth={s.hindsight ? 2.5 : 2} className="dotmark" />
                  <text x={lab.x} y={lab.y} textAnchor={lab.anchor} className={`dot-label${s.key === "strategy" ? " strong" : ""}`}>{text(s)}</text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <figcaption className="fine">{shown ? `${shown.label}: ${pct(shown.cagr, 2)} a year, worst fall ${pct(shown.mdd, 1)}, 2022 ${spct(shown.r2022, 1)}.` : ""} Hollow dots use hindsight. {narrow ? "Tap" : "Click"} a dot to compare it with the rule below.</figcaption>
    </figure>
  );
}

/** Difference in yearly growth (rule minus alternative) with its 95 percent bootstrap range. */
function GapPlot({ data, selected, onSelect }: { data: SiteData; selected: string; onSelect: (k: string) => void }) {
  const mode = useMode();
  const label = (k: string) => data.alternatives.series.find(s => s.key === k)!.label;
  const lim = Math.ceil(Math.max(...data.alternatives.versus.flatMap(v => v.ci.map(Math.abs))) * 200) / 200;
  const pos = (v: number) => `${((v + lim) / (2 * lim)) * 100}%`;
  const motion = useMotion();
  const [box, seen] = useInView<HTMLDivElement>(0.4);
  return (
    <div className={`gap-plot${seen || !motion ? " in" : ""}`} ref={box} role="group" aria-label="How much faster the rule grew than each alternative, with the range that luck could explain">
      <div className="gap-axis" aria-hidden="true"><span>Alternative ahead</span><span>Rule ahead</span></div>
      {data.alternatives.versus.map((v, i) => (
        <button key={v.key} type="button" className={`gap-row${v.key === selected ? " active" : ""}`} onClick={() => onSelect(v.key)} style={{ "--i": i } as CSSProperties}
          aria-pressed={v.key === selected}>
          <span className="gap-name"><span className="sr-only">Versus </span>{label(v.key)}</span>
          <span className="gap-track">
            <span className="gap-zero" style={{ left: pos(0) }} />
            <span className="gap-range" style={{ left: pos(v.ci[0]), width: `calc(${pos(v.ci[1])} - ${pos(v.ci[0])})`, transformOrigin: `${((v.diff - v.ci[0]) / (v.ci[1] - v.ci[0])) * 100}% 50%` }} />
            <span className="gap-point" style={{ left: pos(v.diff) }} />
          </span>
          <span className="gap-value"><strong>{spct(v.diff, 2)}<span className="sr-only"> a year, plausible range {spct(v.ci[0], 2)} to {spct(v.ci[1], 2)};</span></strong>{mode === "expert" ? <small>P(IR&gt;0) {num(v.pAbove)}</small> : <small>ahead {pct(v.ahead3y, 0)} of 3-yr spells</small>}</span>
        </button>
      ))}
      <p className="fine">{mode === "expert" ? "Point: CAGR difference. Bar: 95 percent stationary block-bootstrap interval. Every bar crosses zero." : "Dot: how much faster the rule grew each year. Bar: the range that luck alone could explain. Every bar crosses zero, so no gap is proven."}</p>
    </div>
  );
}

export function Worth({ data }: { data: SiteData }) {
  const { alternatives: copy } = data.copy.chapters;
  const expert = useMode() === "expert";
  const [selected, setSelected] = useState("shy");
  const series = data.alternatives.series;
  const rule = series.find(s => s.key === "strategy")!;
  const alt = series.find(s => s.key === selected) ?? series[1];
  const rows = useMemo(() => data.alternatives.dates.map((date, i) => ({ date, rule: rule.growth[i], alt: alt.growth[i] })), [data.alternatives.dates, rule, alt]);
  const motion = useMotion();
  const ticks = yearTicks(data.alternatives.dates, 4);
  return (
    <Chapter id="worth" n="05" title={copy.title}>
      <Txt c={copy.intro} className="lede" />
      {expert ? (
        <div className="split wide-left">
          <div className="panel"><h3 className="panel-title">Growth against worst fall</h3><RiskMap series={series} selected={selected} onSelect={k => k !== "strategy" && setSelected(k)} /></div>
          <div className="panel"><h3 className="panel-title">Was the difference luck?</h3><GapPlot data={data} selected={selected} onSelect={setSelected} /></div>
        </div>
      ) : (
        <div className="panel"><h3 className="panel-title">Growth against worst fall</h3><RiskMap series={series} selected={selected} onSelect={k => k !== "strategy" && setSelected(k)} /></div>
      )}
      <div className="panel">
        <div className="panel-row">
          <h3 className="panel-title">The rule against: {alt.label}{alt.hindsight && <span className="badge">hindsight</span>}</h3>
          <select aria-label="Choose an alternative" value={selected} onChange={e => setSelected(e.target.value)}>
            {series.filter(s => s.key !== "strategy").map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>
        <p className="fine">{alt.plain}</p>
        <LegendKey items={[{ label: `The rule · ${usd(rule.final)}`, color: COLOR.strategy }, { label: `${alt.label} · ${usd(alt.final)}`, color: altColor(alt.key) }]} />
        <div className="chart" style={{ height: 300 }}>
          <Figure spec={{
            data: rows, margin: { top: 8, right: 24, left: 4, bottom: 0 },
            rules: [{ id: "base", y: 10000, stroke: "var(--text-tertiary)", dash: "2 4" }],
            x: { key: "date", ticks, format: d => String(d).slice(0, 4) },
            y: { domain: ["auto", "auto"], format: usdK, width: 56 },
            tip: label => {
              const row = rows.find(r => r.date === label)!;
              return <TipBody title={monthYear(String(label))} rows={[{ name: "The rule", value: usd(row.rule), color: COLOR.strategy }, { name: alt.label, value: usd(row.alt), color: altColor(alt.key) }]} />;
            },
            lines: [
              { key: "alt", id: alt.key, color: altColor(alt.key), width: 2, animate: motion ? { duration: 1300, easing: "ease-out" } : undefined },
              { key: "rule", color: COLOR.strategy, width: 2.75 },
            ],
          }} />
        </div>
      </div>
      <ol className="findings">
        {copy.points.filter(p => expert || STORY_POINTS.has(p.id)).map(p => {
          const target = POINT_TO_ALT[p.id];
          return (
            <li key={p.id} className={target && target === selected ? "active" : undefined}>
              <Txt c={p} />
              {target && <button type="button" className="chip" onClick={() => setSelected(target)}>Show on chart</button>}
            </li>
          );
        })}
      </ol>
      <DataTable caption={`Every approach, ${longDate(data.alternatives.dates[0])} to ${longDate(data.alternatives.dates[data.alternatives.dates.length - 1])}`}
        head={["Approach", "$10,000 became", "Per year", "Ups and downs", "Worst fall", "2022", "Uses hindsight"]}
        rows={series.map(s => [s.label, usd(s.final), pct(s.cagr, 2), pct(s.vol, 2), pct(s.mdd, 1), spct(s.r2022, 1), s.hindsight ? "Yes" : "No"])} />
      {expert && <CarryTable data={data} />}
    </Chapter>
  );
}

// ---------------------------------------------------------------------------
// Carry and duration: two fixed-income tests of the rule (technical report)
// ---------------------------------------------------------------------------
function CarryTable({ data }: { data: SiteData }) {
  const ci = (v: { diff: number; ci: number[] } | null) =>
    v ? <>{spct(v.diff, 2)}<span className="ci">{spct(v.ci[0], 2)} to {spct(v.ci[1], 2)}</span></> : "—";
  return (
    <div className="panel">
      <h3 className="panel-title">Carry and duration: two bond-market tests</h3>
      <p className="fine">
        Carry = yield at the fund’s maturity − 3-month T-bill + duration × local curve slope (roll-down), from FRED constant-maturity yields known at each month-end.
        “Carry filter” allows IEF/TLT only while their carry is positive; “Trend and carry” requires both. “Same average duration” is a SHY/IEF mix reset monthly to the rule’s
        average duration ({num(data.carry.real.durationTarget)}y since {data.carry.real.start.slice(0, 4)}, {num(data.carry.before.durationTarget)}y before), with hindsight.
        Brackets: 95 percent stationary block-bootstrap interval for the CAGR difference. Both variants were run after publication and are not adopted.
      </p>
      {(["real", "before"] as const).map(k => {
        const P = data.carry[k];
        return (
          <div className="data-table" key={k}>
            <div className="table-scroll flat" tabIndex={0} role="region" aria-label={`${P.label}: carry and duration tests`}>
            <table>
              <caption>{P.label}, {longDate(P.start)} to {longDate(P.end)}</caption>
              <thead><tr><th scope="col">Version</th><th scope="col">Per year</th><th scope="col">Volatility</th><th scope="col">Worst fall</th><th scope="col">Sharpe over T-bills</th><th scope="col">Avg duration</th>{k === "real" && <th scope="col">2022</th>}<th scope="col">Minus the rule</th><th scope="col">Minus short bonds</th></tr></thead>
              <tbody>
                {P.rows.map(r => (
                  <tr key={r.key} className={r.key === "strategy" ? "base" : undefined}>
                    <th scope="row">{r.label}{r.hindsight && <span className="badge">hindsight</span>}</th>
                    <td>{pct(r.cagr, 2)}</td><td>{pct(r.vol, 2)}</td><td>{pct(r.mdd, 1)}</td><td>{num(r.sharpe)}</td>
                    <td>{r.duration == null ? "—" : `${num(r.duration)}y`}</td>
                    {k === "real" && <td>{r.r2022 == null ? "—" : spct(r.r2022, 1)}</td>}
                    <td>{ci(r.vsRule)}</td><td>{ci(r.vsShy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
