"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import type { SiteData, SeriesKey, Asset } from "@/lib/site-data";
import { Chapter, COLOR, DataTable, FUND_NAME, INK, LegendKey, SERIES_NAME, TipBody, Txt, longDate, monthYear, pct, spct, usd, usdK, useMode, usePrefersReducedMotion } from "./ui";

const AXIS = { fontSize: 12, fill: "var(--text-secondary)" };
const GRID = "var(--grid)";

// ---------------------------------------------------------------------------
// The $10,000 race
// ---------------------------------------------------------------------------
type RaceKey = SeriesKey | "inflation";

export function Race({ data }: { data: SiteData }) {
  const { result } = data.copy.chapters;
  const mode = useMode();
  const rows = useMemo(() => data.growth.map((g, t) => ({ ...g, t })), [data.growth]);
  const n = rows.length;
  const [idx, setIdx] = useState(n - 1);
  const [playing, setPlaying] = useState(false);
  const [showStocks, setShowStocks] = useState(false);
  const [showInflation, setShowInflation] = useState(true);
  const played = useRef(false);
  const frame = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  const play = () => {
    if (reduced) { setIdx(n - 1); return; }
    setIdx(0);
    setPlaying(true);
  };

  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    const duration = 7000;
    const tick = (now: number) => {
      const next = Math.min(n - 1, Math.round(((now - start) / duration) * (n - 1)));
      setIdx(next);
      if (next < n - 1) frame.current = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    frame.current = requestAnimationFrame(tick);
    return () => { if (frame.current) cancelAnimationFrame(frame.current); };
  }, [playing, n]);

  // Play once, the first time the chart scrolls into view.
  useEffect(() => {
    const el = box.current;
    if (!el || reduced) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && !played.current) {
        played.current = true;
        setIdx(0);
        setPlaying(true);
      }
    }, { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [reduced]);

  const keys: RaceKey[] = ["strategy", "agg", "cash", ...(showStocks ? ["spy" as const] : []), ...(showInflation ? ["inflation" as const] : [])];
  const visible = rows.slice(0, idx + 1);
  const yMax = Math.max(...keys.map(k => Math.max(...rows.map(r => (r[k] ?? 0) as number))));
  const step = yMax > 60000 ? 20000 : 5000;
  const current = rows[idx];
  const board = (["strategy", "agg", "cash", ...(showStocks ? ["spy"] : [])] as SeriesKey[])
    .map(k => ({ k, v: current[k] }))
    .sort((a, b) => b.v - a.v);
  const years = rows.filter((r, i) => i === n - 1 || r.date.slice(5, 7) === "12");

  return (
    <Chapter id="race" n="03" title={result.title}>
      <Txt c={result.growth} className="lede" />
      <div className="panel race" ref={box}>
        <div className="race-head">
          <div className="race-date" aria-live="off"><span className="stat-label">Value of $10,000 on</span><strong>{monthYear(current.date)}</strong></div>
          <ol className="scoreboard">
            {board.map((b, i) => (
              <li key={b.k}><span className="rank">{i + 1}</span><span className="dot" style={{ background: COLOR[b.k] }} />{SERIES_NAME[b.k]}<strong>{usd(b.v)}</strong></li>
            ))}
          </ol>
        </div>
        <div className="chart-controls">
          <button type="button" className="button small primary" onClick={play} disabled={playing}>{playing ? "Racing…" : "▶ Replay the race"}</button>
          <label className="check"><input type="checkbox" checked={showStocks} onChange={e => setShowStocks(e.target.checked)} /> Add stocks</label>
          <label className="check"><input type="checkbox" checked={showInflation} onChange={e => setShowInflation(e.target.checked)} /> Inflation line</label>
          <input aria-label="Scrub through time" className="scrub" type="range" min={0} max={n - 1} value={idx} onChange={e => { setPlaying(false); setIdx(Number(e.target.value)); }} />
        </div>
        <LegendKey items={keys.map(k => ({ label: k === "inflation" ? "Inflation (what $10,000 needed to keep its buying power)" : SERIES_NAME[k], color: COLOR[k], dashed: k === "inflation" }))} />
        <div className="chart" style={{ height: 380 }}>
          <ResponsiveContainer>
            <LineChart data={visible} margin={{ top: 8, right: 24, left: 4, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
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
              {keys.map(k => <Line key={k} dataKey={k} stroke={COLOR[k]} strokeWidth={k === "strategy" ? 2.75 : 2} strokeDasharray={k === "inflation" ? "4 4" : undefined} dot={false} isAnimationActive={false} connectNulls={false} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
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

export function Crises({ data }: { data: SiteData }) {
  const { crises } = data.copy.chapters;
  const mode = useMode();
  const [active, setActive] = useState(data.episodes.length - 1);
  const tabs = useRef<HTMLDivElement>(null);
  // Keep the selected episode visible in the sideways-scrolling tab strip (phones).
  useEffect(() => {
    const list = tabs.current;
    const tab = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (list && tab && list.scrollWidth > list.clientWidth) list.scrollTo({ left: Math.max(0, tab.offsetLeft - list.offsetLeft - 16), behavior: "auto" });
  }, [active]);
  const ep = data.episodes[active];
  const copy = crises.episodes.find(e => e.id === ep.id)!;
  const path = ep.path.map(p => ({ ...p, ...Object.fromEntries(CRISIS_KEYS.map(k => [k, p[k] * 10000])) }));
  const maxAbs = Math.max(...CRISIS_KEYS.map(k => Math.abs(ep.returns[k])), 0.05);
  return (
    <Chapter id="crises" n="04" title={crises.title}>
      <div className="tabs" role="tablist" aria-label="Episodes" ref={tabs}>
        {data.episodes.map((e, i) => (
          <button key={e.id} role="tab" id={`tab-${e.id}`} aria-selected={i === active} aria-controls="crisis-panel" type="button" onClick={() => setActive(i)} className={i === active ? "active" : undefined}>
            <span className="tab-kind">{e.kind}</span>{e.title}
          </button>
        ))}
      </div>
      <div className="panel crisis" id="crisis-panel" role="tabpanel" aria-labelledby={`tab-${ep.id}`}>
        <div className="crisis-text">
          <p className="crisis-dates">{longDate(ep.start_date)} → {longDate(ep.end_date)}{mode === "expert" && <> · {ep.trading_days} trading days · 10Y {ep.ten_year_yield.start.toFixed(2)}% → {ep.ten_year_yield.end.toFixed(2)}%</>}</p>
          <Txt c={copy} className="crisis-story" />
          <div className="bars" role="list" aria-label="Return over the episode">
            {CRISIS_KEYS.map(k => {
              const v = ep.returns[k];
              const w = (Math.abs(v) / maxAbs) * 50;
              return (
                <div className="bar-row" role="listitem" key={k}>
                  <span className="bar-name"><span className="dot" style={{ background: COLOR[k] }} />{SERIES_NAME[k]}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ background: COLOR[k], width: `${w}%`, left: v < 0 ? `${50 - w}%` : "50%" }} /><span className="impact-zero" /></span>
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
        </div>
        <div className="crisis-chart">
          <LegendKey items={CRISIS_KEYS.map(k => ({ label: SERIES_NAME[k], color: COLOR[k] }))} />
          <div className="chart" style={{ height: 300 }}>
            <ResponsiveContainer>
              <LineChart data={path} margin={{ top: 8, right: 28, left: 4, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={false} minTickGap={60} tickFormatter={d => monthYear(String(d))} />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} width={56} domain={["auto", "auto"]} tickFormatter={usdK} />
                <ReferenceLine y={10000} stroke="var(--text-tertiary)" strokeDasharray="2 4" />
                <Tooltip isAnimationActive={false} content={({ active: on, payload, label }) => {
                  if (!on || !payload?.length) return null;
                  const row = path.find(p => p.date === label)!;
                  return <TipBody title={longDate(String(label))} rows={CRISIS_KEYS.map(k => ({ name: SERIES_NAME[k], value: usd(row[k]), color: COLOR[k] }))} />;
                }} />
                {CRISIS_KEYS.map(k => <Line key={k} dataKey={k} stroke={COLOR[k]} strokeWidth={k === "strategy" ? 2.75 : 2} dot={false} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="fine">$10,000 invested at the start of the episode. {mode === "expert" ? ep.rule : ""}</p>
        </div>
      </div>
      <DataTable caption="All five episodes" head={["Episode", "The rule", "Bond market", "Stocks", "Cash", "Average in short fund"]}
        rows={data.episodes.map(e => [e.title, spct(e.returns.strategy), spct(e.returns.agg), spct(e.returns.spy), spct(e.returns.cash), pct(e.average_allocation.SHY, 0)])} />
    </Chapter>
  );
}
