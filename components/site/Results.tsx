"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import type { SiteData, SeriesKey, Asset } from "@/lib/site-data";
import { Chapter, COLOR, DataTable, FUND_NAME, INK, LegendKey, longDate, monthYear, NearView, niceTicks, pct, SERIES_NAME, spct, TipBody, Txt, usd, usdK, useMode, useMotion } from "./ui";

const AXIS = { fontSize: 12, fill: "var(--text-secondary)" };
const GRID = "var(--grid)";

// ---------------------------------------------------------------------------
// The $10,000 race
// ---------------------------------------------------------------------------
type RaceKey = SeriesKey | "inflation";

export function Race({ data }: { data: SiteData }) {
  const { result } = data.copy.chapters;
  const mode = useMode();
  const motion = useMotion();
  const rows = useMemo(() => data.growth.map((g, t) => ({ ...g, t })), [data.growth]);
  const n = rows.length;
  const [idx, setIdx] = useState(n - 1);
  const [playing, setPlaying] = useState(false);
  const [showStocks, setShowStocks] = useState(false);
  const [showInflation, setShowInflation] = useState(true);
  const played = useRef(false);
  const frame = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const play = () => { setIdx(0); setPlaying(true); };

  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    const duration = 9000;
    const tick = (now: number) => {
      const next = Math.min(n - 1, Math.round(((now - start) / duration) * (n - 1)));
      setIdx(next);
      if (next < n - 1) frame.current = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    frame.current = requestAnimationFrame(tick);
    return () => { if (frame.current) cancelAnimationFrame(frame.current); };
  }, [playing, n]);

  // Plain English: the race runs once, the first time the chart scrolls into view. Expert: the finished chart.
  useEffect(() => {
    const el = box.current;
    if (!motion) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPlaying(false); setIdx(n - 1);
      return;
    }
    if (!el || played.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && !played.current) {
        played.current = true;
        setIdx(0);
        setPlaying(true);
      }
    }, { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [motion, n]);

  const keys: RaceKey[] = ["strategy", "agg", "cash", ...(showStocks ? ["spy" as const] : []), ...(showInflation ? ["inflation" as const] : [])];
  const visible = rows.slice(0, idx + 1);
  const yMax = Math.max(...keys.map(k => Math.max(...rows.map(r => (r[k] ?? 0) as number))));
  const step = yMax > 60000 ? 20000 : 5000;
  const current = rows[idx];
  const contenders = ["strategy", "agg", "cash", ...(showStocks ? ["spy"] : [])] as SeriesKey[];
  const board = contenders.map(k => ({ k, v: current[k] })).sort((a, b) => b.v - a.v);
  const barMax = Math.max(...contenders.map(k => Math.max(...rows.map(r => r[k]))));
  const years = rows.filter((r, i) => i === n - 1 || r.date.slice(5, 7) === "12");

  // Crisis periods shade in as the race reaches them; while inside one, its story is told under the date.
  const index = (iso: string) => { const k = rows.findIndex(r => r.date >= iso); return k < 0 ? n - 1 : k; };
  const crises = data.episodes.filter(e => e.id !== "lag-years").map(e => ({
    ...e, a: index(e.start_date), b: Math.max(index(e.start_date) + 1, index(e.end_date)),
    // Labelled by the year in the middle of the episode (the 2022 episode starts on 31 Dec 2021).
    mid: new Date((Date.parse(e.start_date) + Date.parse(e.end_date)) / 2).getUTCFullYear().toString(),
  }));
  const live = playing ? crises.find(c => idx >= c.a && idx <= c.b + 10) : undefined;
  const head = (k: string) => function Head(props: { cx?: number; cy?: number; index?: number }) {
    if (!playing || props.index !== visible.length - 1 || props.cx == null || props.cy == null) return <g key={`${k}-${props.index}`} />;
    return <circle key={`${k}-head`} cx={props.cx} cy={props.cy} r={k === "strategy" ? 5 : 4} fill={COLOR[k as RaceKey]} stroke="var(--surface-0)" strokeWidth={2} />;
  };

  return (
    <Chapter id="race" n="03" title={result.title}>
      <Txt c={result.growth} className="lede" />
      <div className="panel race" ref={box}>
        <div className="race-head">
          <div className="race-date" aria-live="off">
            <span className="stat-label">Value of $10,000 on</span>
            <strong>{monthYear(current.date)}</strong>
            <p className={`race-caption${live ? " on" : ""}`} aria-hidden={!live}>
              {live ? <><span className="badge">{live.kind}</span> {live.title}: the rule {spct(live.returns.strategy, 0)}, bond market {spct(live.returns.agg, 0)}, stocks {spct(live.returns.spy, 0)}</> : "\u00a0"}
            </p>
          </div>
          <ol className="race-bars" style={{ height: contenders.length * 34 }} aria-label="Standings">
            {contenders.map(k => {
              const rank = board.findIndex(b => b.k === k);
              return (
                <li key={k} style={{ transform: `translateY(${rank * 34}px)` }}>
                  <span className="rank">{rank + 1}</span>
                  <span className="race-name">{SERIES_NAME[k]}</span>
                  <span className="race-track"><span className="race-fill" style={{ width: `${(current[k] / barMax) * 100}%`, background: COLOR[k] }} /></span>
                  <strong>{usd(current[k])}</strong>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="chart-controls">
          {motion && <button type="button" className="button small primary" onClick={play} disabled={playing}>{playing ? "Racing…" : "▶ Replay the race"}</button>}
          <label className="check"><input type="checkbox" checked={showStocks} onChange={e => setShowStocks(e.target.checked)} /> Add stocks</label>
          <label className="check"><input type="checkbox" checked={showInflation} onChange={e => setShowInflation(e.target.checked)} /> Inflation line</label>
          <input aria-label="Scrub through time" className="scrub" type="range" min={0} max={n - 1} value={idx} onChange={e => { setPlaying(false); setIdx(Number(e.target.value)); }} />
        </div>
        <LegendKey items={keys.map(k => ({ label: k === "inflation" ? "Inflation (what $10,000 needed to keep its buying power)" : SERIES_NAME[k], color: COLOR[k], dashed: k === "inflation" }))} />
        <div className="chart" style={{ height: 380 }}>
          <NearView>
          <ResponsiveContainer>
            <LineChart data={visible} margin={{ top: 20, right: 24, left: 4, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              {crises.filter(c => c.a <= idx).map(c => (
                <ReferenceArea key={c.id} x1={c.a} x2={Math.min(c.b, idx)} fill="var(--highlight)" fillOpacity={1} ifOverflow="hidden"
                  label={{ value: c.mid, position: "top", fontSize: 11, fill: "var(--text-tertiary)", fontFamily: "var(--mono)" }} />
              ))}
              <XAxis dataKey="t" type="number" domain={[0, n - 1]} tick={AXIS} tickLine={false} axisLine={false}
                ticks={rows.filter(r => r.date.slice(5, 7) === "01" && Number(r.date.slice(0, 4)) % 4 === 0).map(r => r.t)}
                tickFormatter={t => rows[t]?.date.slice(0, 4) ?? ""} />
              <YAxis domain={[0, Math.ceil(yMax / step) * step]} ticks={Array.from({ length: Math.ceil(yMax / step) + 1 }, (_, k) => k * step)} tick={AXIS} tickLine={false} axisLine={false} width={56} tickFormatter={usdK} />
              <ReferenceLine y={10000} stroke="var(--text-tertiary)" strokeDasharray="2 4" />
              <Tooltip isAnimationActive={false} cursor={{ stroke: "var(--text-tertiary)" }} content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const row = rows[Number(label)];
                return <TipBody title={monthYear(row.date)} rows={keys.filter(k => row[k] != null).map(k => ({ name: SERIES_NAME[k], value: usd(row[k] as number), color: COLOR[k] }))} />;
              }} />
              {keys.map(k => <Line key={k} dataKey={k} stroke={COLOR[k]} strokeWidth={k === "strategy" ? 2.75 : 2} strokeDasharray={k === "inflation" ? "4 4" : undefined} dot={head(k)} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface-0)" }} isAnimationActive={false} connectNulls={false} />)}
            </LineChart>
          </ResponsiveContainer>
          </NearView>
        </div>
        <p className="fine">Shaded: the crises in the next chapter. {mode === "expert" ? `Month-end values, total return; the rule is net of ${data.meta.costBps} bp per trade. Inflation is CPI-U.` : "Drag the slider to stop at any month."}</p>
        <DataTable caption="Value of $10,000 at each year end" head={["Date", "The rule", "Bond market", "Stocks", "Cash", "Inflation"]}
          rows={years.map(r => [monthYear(r.date), usd(r.strategy), usd(r.agg), usd(r.spy), usd(r.cash), r.inflation == null ? "—" : usd(r.inflation)])} />
      </div>
      <div className="cols-3">
        <div className="card"><h3>The trade-off</h3><Txt c={result.tradeoff} /></div>
        <div className="card"><h3>And stocks?</h3><Txt c={result.stocks} /></div>
        <div className="card stats-card">
          {(["strategy", "agg", "cash"] as SeriesKey[]).map(k => (
            <div key={k} className="stat-line"><span><span className="dot" style={{ background: COLOR[k] }} />{SERIES_NAME[k]}</span>
              <strong>{mode === "expert" ? `${pct(data.stats[k].cagr, 2)} / yr` : `${pct(data.stats[k].cagr, 1)} a year`}</strong>
              <small>{data.stats[k].mdd > -0.0005 ? "never fell in value" : `worst fall ${pct(data.stats[k].mdd, 1)}`}</small></div>
          ))}
        </div>
      </div>
    </Chapter>
  );
}

// ---------------------------------------------------------------------------
// Five crises
// ---------------------------------------------------------------------------
const CRISIS_KEYS: SeriesKey[] = ["strategy", "agg", "spy", "cash"];
const ASSETS: Asset[] = ["SHY", "IEF", "TLT"];

/** About `max` evenly spaced, readable date ticks for a daily series: months or years for long spells, days for short ones. */
function dateTicks(dates: string[], max = 5) {
  const months = (Number(dates[dates.length - 1].slice(0, 4)) - Number(dates[0].slice(0, 4))) * 12 + Number(dates[dates.length - 1].slice(5, 7)) - Number(dates[0].slice(5, 7));
  if (months < 3) {
    const every = Math.ceil(dates.length / max);
    return { ticks: dates.filter((_, i) => i % every === 0), format: (d: string) => `${Number(d.slice(8, 10))} ${monthYear(d).slice(0, 3)}` };
  }
  const step = [1, 2, 3, 6, 12, 24].find(k => months / k <= max) ?? 24;
  const firsts = dates.filter((d, i) => i > 0 && d.slice(0, 7) !== dates[i - 1].slice(0, 7));
  const ticks = firsts.filter(d => ((Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1) % step) === 0);
  return { ticks, format: (d: string) => (step >= 12 ? d.slice(0, 4) : monthYear(d)) };
}

export function Crises({ data }: { data: SiteData }) {
  const { crises } = data.copy.chapters;
  const mode = useMode();
  const motion = useMotion();
  const [active, setActive] = useState(data.episodes.length - 1);
  const tabs = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  // Fade whichever end of the tab strip has more tabs hidden past it (phones), so it reads as scrollable.
  const measure = () => {
    const list = tabs.current;
    if (!list) return;
    const left = list.scrollLeft > 4;
    const right = list.scrollLeft + list.clientWidth < list.scrollWidth - 4;
    setEdges(e => (e.left === left && e.right === right ? e : { left, right }));
  };
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  // Keep the selected episode visible in the sideways-scrolling tab strip.
  useEffect(() => {
    const list = tabs.current;
    const tab = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (list && tab && list.scrollWidth > list.clientWidth) list.scrollTo({ left: Math.max(0, tab.offsetLeft - list.offsetLeft - 16), behavior: "auto" });
    measure();
  }, [active]);
  const ep = data.episodes[active];
  const copy = crises.episodes.find(e => e.id === ep.id)!;
  const path = ep.path.map(p => ({ ...p, ...Object.fromEntries(CRISIS_KEYS.map(k => [k, p[k] * 10000])) }));
  const maxAbs = Math.max(...CRISIS_KEYS.map(k => Math.abs(ep.returns[k])), 0.05);
  const values = path.flatMap(p => CRISIS_KEYS.map(k => p[k] as number));
  const y = niceTicks(Math.min(...values), Math.max(...values), 4);
  const x = dateTicks(path.map(p => p.date));
  const go = (i: number) => setActive((i + data.episodes.length) % data.episodes.length);
  const short = (i: number) => { const t = data.episodes[(i + data.episodes.length) % data.episodes.length].title; return t.match(/\d{4}(–\d{4})?/)?.[0] ?? t; };
  return (
    <Chapter id="crises" n="04" title={crises.title}>
      <div className={`tabs-wrap${edges.left ? " fade-l" : ""}${edges.right ? " fade-r" : ""}`}>
        <div className="tabs" role="tablist" aria-label="Episodes" ref={tabs} onScroll={measure}>
          {data.episodes.map((e, i) => (
            <button key={e.id} role="tab" id={`tab-${e.id}`} aria-selected={i === active} aria-controls="crisis-panel" type="button" onClick={() => setActive(i)} className={i === active ? "active" : undefined}
              onKeyDown={ev => { if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") { ev.preventDefault(); const k = (i + (ev.key === "ArrowRight" ? 1 : -1) + data.episodes.length) % data.episodes.length; setActive(k); tabs.current?.querySelectorAll<HTMLElement>("[role=tab]")[k]?.focus(); } }}
              tabIndex={i === active ? 0 : -1}>
              <span className="tab-kind">{e.kind}</span>{e.title}
            </button>
          ))}
        </div>
      </div>
      <div className="panel crisis" id="crisis-panel" role="tabpanel" aria-labelledby={`tab-${ep.id}`} key={ep.id}>
        <div className="crisis-text">
          <p className="crisis-dates">{longDate(ep.start_date)} → {longDate(ep.end_date)}{mode === "expert" && <> · {ep.trading_days} trading days · 10Y {ep.ten_year_yield.start.toFixed(2)}% → {ep.ten_year_yield.end.toFixed(2)}%</>}</p>
          <Txt c={copy} className="crisis-story" />
          <div className="bars" role="list" aria-label="Return over the episode">
            {CRISIS_KEYS.map((k, i) => {
              const v = ep.returns[k];
              const w = (Math.abs(v) / maxAbs) * 50;
              return (
                <div className="bar-row" role="listitem" key={k}>
                  <span className="bar-name"><span className="dot" style={{ background: COLOR[k] }} />{SERIES_NAME[k]}</span>
                  <span className="bar-track"><span className={`bar-fill grow ${v < 0 ? "neg" : "pos"}`} style={{ background: COLOR[k], width: `${w}%`, left: v < 0 ? `${50 - w}%` : "50%", animationDelay: `${300 + i * 120}ms` }} /><span className="impact-zero" /></span>
                  <strong>{spct(v, 1)}</strong>
                </div>
              );
            })}
          </div>
          <div className="alloc">
            <span className="stat-label">What the rule held, on average</span>
            <div className="alloc-bar">
              {ASSETS.map(a => ep.average_allocation[a] > 0.005 && <span key={a} style={{ flexGrow: ep.average_allocation[a], background: COLOR[a], color: INK[a] }} title={`${FUND_NAME[a]} ${pct(ep.average_allocation[a], 0)}`}>{ep.average_allocation[a] > 0.1 ? `${FUND_NAME[a]} ${pct(ep.average_allocation[a], 0)}` : ""}</span>)}
            </div>
          </div>
          <div className="chip-row">
            <button type="button" className="chip" onClick={() => go(active - 1)} aria-label={`Previous episode: ${data.episodes[(active - 1 + data.episodes.length) % data.episodes.length].title}`}>← {short(active - 1)}</button>
            <button type="button" className="chip" onClick={() => go(active + 1)} aria-label={`Next episode: ${data.episodes[(active + 1) % data.episodes.length].title}`}>{short(active + 1)} →</button>
          </div>
        </div>
        <div className="crisis-chart">
          <LegendKey items={CRISIS_KEYS.map(k => ({ label: SERIES_NAME[k], color: COLOR[k] }))} />
          <div className="chart" style={{ height: 300 }}>
            <NearView>
            <ResponsiveContainer>
              <LineChart data={path} margin={{ top: 8, right: 28, left: 4, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={false} ticks={x.ticks} interval={0} tickFormatter={d => x.format(String(d))} />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} width={56} domain={y.domain} ticks={y.ticks} tickFormatter={usdK} />
                <ReferenceLine y={10000} stroke="var(--text-tertiary)" strokeDasharray="2 4" />
                <Tooltip isAnimationActive={false} content={({ active: on, payload, label }) => {
                  if (!on || !payload?.length) return null;
                  const row = path.find(p => p.date === label)!;
                  return <TipBody title={longDate(String(label))} rows={CRISIS_KEYS.map(k => ({ name: SERIES_NAME[k], value: usd(row[k]), color: COLOR[k] }))} />;
                }} />
                {CRISIS_KEYS.map(k => <Line key={k} dataKey={k} stroke={COLOR[k]} strokeWidth={k === "strategy" ? 2.75 : 2} dot={false} isAnimationActive={motion} animationDuration={1400} animationEasing="ease-out" />)}
              </LineChart>
            </ResponsiveContainer>
            </NearView>
          </div>
          <p className="fine">$10,000 invested at the start of the episode. {mode === "expert" ? ep.rule : ""}</p>
        </div>
      </div>
      <DataTable caption="All five episodes" head={["Episode", "The rule", "Bond market", "Stocks", "Cash", "Average in short fund"]}
        rows={data.episodes.map(e => [e.title, spct(e.returns.strategy), spct(e.returns.agg), spct(e.returns.spy), spct(e.returns.cash), pct(e.average_allocation.SHY, 0)])} />
    </Chapter>
  );
}
