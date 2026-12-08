"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SiteData } from "@/lib/site-data";
import { deflatedSharpe, expectedMaxSharpe, probabilisticSharpe, returnMoments, runBacktest, type EngineData, type EngineParams, type EngineResult } from "@/lib/engine";
import { AnimatedNumber, Chapter, COLOR, FUND_NAME, LegendKey, Segmented, TipBody, Txt, monthYear, num, pct, spct, usd, usdK, useMode, yearTicks } from "./ui";

const AXIS = { fontSize: 12, fill: "var(--text-secondary)" };
type Kind = "rule" | "fixed";
interface Settings { kind: Kind; momentum: number; volatility: number; cost: number; offset: number; filter: boolean; mix: [number, number, number] }
const BASELINE: Settings = { kind: "rule", momentum: 60, volatility: 20, cost: 2, offset: 0, filter: true, mix: [60, 25, 15] };
const ORDINAL = (k: number) => (k === 0 ? "Last trading day" : `${k + 1}${k === 1 ? "nd" : k === 2 ? "rd" : "th"}-last trading day`);

function toParams(s: Settings): EngineParams {
  const base = { momentumWindow: s.momentum, volatilityWindow: s.volatility, transactionCostBps: s.cost, rebalanceOffset: s.offset };
  if (s.kind === "fixed") {
    const total = s.mix[0] + s.mix[1] + s.mix[2];
    const w = s.mix.map(v => v / total) as [number, number, number];
    w[2] = 1 - w[0] - w[1];
    return { ...base, fixedWeights: w };
  }
  return { ...base, trendFilter: s.filter };
}
const keyOf = (s: Settings) => JSON.stringify(s.kind === "fixed" ? { ...s, filter: null, momentum: null, volatility: null } : { ...s, mix: null });

function windowReturn(r: EngineResult, start: string, end: string) {
  const at = (iso: string) => { let k = -1; for (let i = 0; i < r.dates.length && r.dates[i] <= iso; i++) k = i; return k; };
  const a = at(start), b = at(end);
  return a < 0 || b < 0 ? null : r.nav[b] / r.nav[a] - 1;
}

interface Trial { key: string; label: string; sr: number; n: number; skew: number; kurtosis: number; sharpeTbill: number }

export function Lab({ data }: { data: SiteData }) {
  const { lab, evidence } = data.copy.chapters;
  const mode = useMode();
  const [engine, setEngine] = useState<EngineData | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [s, setS] = useState<Settings>(BASELINE);
  const [trials, setTrials] = useState<Trial[]>([]);
  const box = useRef<HTMLDivElement>(null);

  const load = async () => {
    if (engine || state === "loading") return;
    setState("loading");
    try {
      const res = await fetch("/data/site/engine.json");
      setEngine(await res.json());
      setState("idle");
    } catch { setState("error"); }
  };

  // Load the prices when the lab is close to the viewport.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new IntersectionObserver(entries => { if (entries[0].isIntersecting) { void load(); observer.disconnect(); } }, { rootMargin: "600px" });
    observer.observe(el);
    return () => observer.disconnect();
  });

  const baseline = useMemo(() => (engine ? runBacktest(engine, toParams(BASELINE)) : null), [engine]);
  const outcome = useMemo(() => {
    if (!engine) return null;
    try { return { result: runBacktest(engine, toParams(s)), error: null }; }
    catch (e) { return { result: null, error: (e as Error).message }; }
  }, [engine, s]);
  const result = outcome?.result ?? null;

  // Every distinct version you run counts as one trial for the overfitting meter;
  // the published rule is always the first.
  useEffect(() => {
    if (!baseline) return;
    const m = returnMoments(baseline.netReturns.map((v, i) => v - baseline.cashReturns[i]));
    const first = { key: keyOf(BASELINE), label: "Published rule", sr: m.sharpe, n: m.n, skew: m.skew, kurtosis: m.kurtosis, sharpeTbill: baseline.metrics.sharpeTbill };
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTrials(list => (list.some(t => t.key === first.key) ? list : [first, ...list]));
  }, [baseline]);

  useEffect(() => {
    if (!result) return;
    const key = keyOf(s);
    const excess = result.netReturns.map((v, i) => v - result.cashReturns[i]);
    const m = returnMoments(excess);
    const label = s.kind === "fixed" ? `Fixed ${s.mix.join("/")}` : `${s.momentum}d / ${s.volatility}d${s.filter ? "" : " · no filter"}${s.offset ? ` · day −${s.offset}` : ""}${s.cost !== 2 ? ` · ${s.cost}bp` : ""}`;
    // Count a version only once you stop moving the controls, so dragging a slider is not many trials.
    const timer = window.setTimeout(() => {
      setTrials(list => (list.some(t => t.key === key) ? list : [...list, { key, label, sr: m.sharpe, n: m.n, skew: m.skew, kurtosis: m.kurtosis, sharpeTbill: result.metrics.sharpeTbill }]));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [result, s]);

  const meter = useMemo(() => {
    if (!trials.length) return null;
    const best = trials.reduce((a, b) => (b.sr > a.sr ? b : a));
    const N = trials.length;
    const mean = trials.reduce((a, t) => a + t.sr, 0) / N;
    const variance = N > 1 ? trials.reduce((a, t) => a + (t.sr - mean) ** 2, 0) / (N - 1) : 0;
    return {
      best, N,
      single: probabilisticSharpe(best.sr, 0, best.n, best.skew, best.kurtosis),
      deflated: deflatedSharpe(best.sr, best.n, best.skew, best.kurtosis, N, variance),
      hurdle: expectedMaxSharpe(N, variance) * Math.sqrt(252),
    };
  }, [trials]);

  const chartRows = useMemo(() => {
    if (!result || !baseline) return [];
    const mine = new Map(result.dates.map((d, i) => [d, result.nav[i]]));
    const rows: { date: string; mine: number | null; base: number; agg: number }[] = [];
    baseline.dates.forEach((d, i) => {
      const last = i === baseline.dates.length - 1 || baseline.dates[i + 1].slice(0, 7) !== d.slice(0, 7);
      if (i === 0 || last) rows.push({ date: d, mine: mine.has(d) ? mine.get(d)! * 10000 : null, base: baseline.nav[i] * 10000, agg: baseline.benchmarkNav[i] * 10000 });
    });
    return rows;
  }, [result, baseline]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS(prev => ({ ...prev, [k]: v }));
  const isBaseline = keyOf(s) === keyOf(BASELINE);
  // Each row: your value, the published rule's, how to show it, and which direction is better.
  type Row = { label: string; mine: number | null; base: number | null; fmt: (v: number) => string; better?: "higher" | "lower"; text?: [string, string] };
  const rows: Row[] = result && baseline ? [
    { label: "$10,000 became", mine: result.nav[result.nav.length - 1] * 10000, base: baseline.nav[baseline.nav.length - 1] * 10000, fmt: usd, better: "higher" },
    { label: "Growth per year", mine: result.metrics.cagr, base: baseline.metrics.cagr, fmt: v => pct(v, 2), better: "higher" },
    { label: "Ups and downs (volatility)", mine: result.metrics.annualizedVolatility, base: baseline.metrics.annualizedVolatility, fmt: v => pct(v, 2), better: "lower" },
    { label: "Worst fall", mine: result.metrics.maxDrawdown, base: baseline.metrics.maxDrawdown, fmt: v => pct(v, 1), better: "higher" },
    { label: "2022", mine: windowReturn(result, "2021-12-31", "2022-12-30"), base: windowReturn(baseline, "2021-12-31", "2022-12-30"), fmt: v => spct(v, 1), better: "higher" },
    { label: "Reward for risk vs cash", mine: result.metrics.sharpeTbill, base: baseline.metrics.sharpeTbill, fmt: v => num(v), better: "higher" },
    ...(mode === "expert" ? [
      { label: "Sharpe at 0% risk-free", mine: result.metrics.sharpe, base: baseline.metrics.sharpe, fmt: (v: number) => num(v), better: "higher" as const },
      { label: "One-way turnover / yr", mine: result.metrics.oneWayTurnoverPerYear, base: baseline.metrics.oneWayTurnoverPerYear, fmt: (v: number) => pct(v, 0) },
      { label: "Cost drag / yr", mine: result.metrics.costDragPerYear, base: baseline.metrics.costDragPerYear, fmt: (v: number) => pct(v, 3), better: "lower" as const },
      { label: "First invested", mine: null, base: null, fmt: String, text: [result.firstInvestableDate, baseline.firstInvestableDate] as [string, string] },
    ] : []),
  ] : [];
  const verdict = (r: Row) => {
    if (r.mine == null || r.base == null || !r.better || isBaseline) return null;
    const d = r.mine - r.base;
    if (Math.abs(d) < Math.max(1e-9, Math.abs(r.base) * 0.005)) return null;
    return (d > 0) === (r.better === "higher") ? "better" : "worse";
  };
  const ticks = baseline ? yearTicks(chartRows.map(r => r.date), 4) : [];

  return (
    <Chapter id="lab" n="10" title={lab.title}>
      <Txt c={lab.intro} className="lede" />
      <div className="lab" ref={box}>
        <form className="panel lab-controls" onSubmit={e => e.preventDefault()} aria-label="Strategy settings">
          <Segmented label="What to test" value={s.kind} onChange={v => set("kind", v)} options={[{ value: "rule", label: "The rule" }, { value: "fixed", label: "A fixed mix" }]} />
          {s.kind === "rule" ? (
            <>
              <Slider id="mom" label="Trend look-back" value={s.momentum} min={10} max={250} step={5} unit="trading days" onChange={v => set("momentum", v)} hint="How far back to check if a fund is rising" />
              <Slider id="vol" label="Jumpiness look-back" value={s.volatility} min={5} max={120} step={5} unit="trading days" onChange={v => set("volatility", v)} hint="How far back to measure how jumpy a fund is" />
              <label className="check"><input type="checkbox" checked={s.filter} onChange={e => set("filter", e.target.checked)} /> Trend filter on (step aside from falling funds)</label>
            </>
          ) : (
            <>
              {(["SHY", "IEF", "TLT"] as const).map((a, i) => (
                <Slider key={a} id={`mix-${a}`} label={`${FUND_NAME[a]} (${a})`} value={s.mix[i]} min={0} max={100} step={5} unit="parts" onChange={v => set("mix", s.mix.map((x, j) => (j === i ? v : x)) as Settings["mix"])} />
              ))}
              <p className="fine">Shares: {(["SHY", "IEF", "TLT"] as const).map((a, i) => `${FUND_NAME[a]} ${pct(s.mix[i] / Math.max(1, s.mix[0] + s.mix[1] + s.mix[2]), 0)}`).join(" · ")}. Rebalanced monthly.</p>
            </>
          )}
          <Slider id="day" label="Trading day" value={s.offset} min={0} max={18} step={1} display={ORDINAL(s.offset)} onChange={v => set("offset", v)} hint="Which day of each month to trade" />
          <Slider id="cost" label="Trading cost" value={s.cost} min={0} max={20} step={0.5} unit="basis points per trade" onChange={v => set("cost", v)} />
          <div className="chip-row">
            <button type="button" className="chip" disabled={isBaseline} onClick={() => setS(BASELINE)}>Reset to the published rule</button>
            <button type="button" className="chip" onClick={() => setS({ ...BASELINE, kind: "fixed", mix: [100, 0, 0] })}>Short bonds only</button>
            <button type="button" className="chip" onClick={() => setS({ ...BASELINE, filter: false })}>Filter off</button>
          </div>
        </form>
        <div className="panel lab-output" aria-busy={!result}>
          {!engine ? (
            <div className="lab-loading">
              {state === "error" ? <><p role="alert">The price data could not be loaded.</p><button type="button" className="button" onClick={() => { setState("idle"); void load(); }}>Try again</button></>
                : <p>{state === "loading" ? `Loading ${Number(data.meta.end.slice(0, 4)) - Number(data.meta.start.slice(0, 4))} years of daily prices…` : <button type="button" className="button primary" onClick={load}>Load the lab</button>}</p>}
            </div>
          ) : outcome?.error ? (
            <p role="alert">These settings can’t run: {outcome.error}</p>
          ) : result && baseline && (
            <>
              <LegendKey items={[{ label: "Your version", color: "var(--series-7)" }, { label: "Published rule", color: COLOR.strategy }, { label: "Bond market", color: COLOR.agg }]} />
              <div className="chart" style={{ height: 300 }}>
                <ResponsiveContainer>
                  <LineChart data={chartRows} margin={{ top: 8, right: 24, left: 4, bottom: 0 }}>
                    <CartesianGrid stroke="var(--grid)" vertical={false} />
                    <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={false} ticks={ticks} interval={0} tickFormatter={d => String(d).slice(0, 4)} />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} width={56} domain={["auto", "auto"]} tickFormatter={usdK} />
                    <ReferenceLine y={10000} stroke="var(--text-tertiary)" strokeDasharray="2 4" />
                    <Tooltip isAnimationActive={false} content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const row = chartRows.find(r => r.date === label)!;
                      return <TipBody title={monthYear(String(label))} rows={[
                        ...(row.mine != null ? [{ name: "Your version", value: usd(row.mine), color: "var(--series-7)" }] : []),
                        { name: "Published rule", value: usd(row.base), color: COLOR.strategy }, { name: "Bond market", value: usd(row.agg), color: COLOR.agg }]} />;
                    }} />
                    <Line dataKey="agg" stroke={COLOR.agg} strokeWidth={1.75} dot={false} isAnimationActive={false} />
                    <Line dataKey="base" stroke={COLOR.strategy} strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line dataKey="mine" stroke="var(--series-7)" strokeWidth={2.5} dot={false} isAnimationActive={false} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {result.firstInvestableDate !== baseline.firstInvestableDate && <p className="fine">Your version starts on {result.firstInvestableDate}: longer look-backs need more history before the first decision.</p>}
              <div className="table-scroll flat"><table className="compare">
                <thead><tr><th scope="col"><span className="sr-only">Measure</span></th><th scope="col">Your version</th><th scope="col">Published rule</th></tr></thead>
                <tbody>{rows.map(r => {
                  const v = verdict(r);
                  return (
                    <tr key={r.label}>
                      <th scope="row">{r.label}</th>
                      <td className="strong">
                        {v && <span className={`delta ${v}`} title={v === "better" ? "Better than the published rule" : "Worse than the published rule"}>{v === "better" ? "▲" : "▼"}<span className="sr-only"> {v}</span></span>}
                        {r.text ? r.text[0] : r.mine == null ? "—" : <AnimatedNumber value={r.mine} format={r.fmt} />}
                      </td>
                      <td>{r.text ? r.text[1] : r.base == null ? "—" : r.fmt(r.base)}</td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
              {!isBaseline && <p className="fine">▲ better / ▼ worse than the published rule. A better backtest is not proof: the meter below counts how many versions you tried.</p>}
            </>
          )}
        </div>
      </div>
      {meter && (
        <div className="panel meter">
          <div className="meter-head">
            <h3 className="panel-title">Overfitting meter</h3>
            <button type="button" className="chip" onClick={() => setTrials(list => list.slice(0, 1))}>Reset my trials</button>
          </div>
          <Txt c={evidence.meter} className="fine" />
          <div className="meter-grid">
            <div>
              <span className="stat-label">Versions you have tried</span><strong className="big"><AnimatedNumber value={meter.N} format={v => String(Math.round(v))} /></strong>
              <span className="fine">Best so far: {meter.best.label} ({mode === "expert" ? `T-bill Sharpe ${num(meter.best.sharpeTbill)}` : `reward-for-risk ${num(meter.best.sharpeTbill)}`})</span>
            </div>
            <div className="meter-bars">
              <MeterBar label={mode === "expert" ? "PSR of the best (ignoring the search)" : "Chance the best one truly beats cash, if it were your only try"} value={meter.single} />
              <MeterBar label={mode === "expert" ? `Deflated Sharpe, ${meter.N} trials` : `Same chance, after allowing for your ${meter.N} ${meter.N === 1 ? "try" : "tries"}`} value={meter.deflated} />
              <p className={`meter-verdict ${meter.deflated >= 0.95 ? "pass" : "fail"}`}>
                {meter.deflated >= 0.95
                  ? `Clears the 95% bar even after allowing for your ${meter.N} ${meter.N === 1 ? "try" : "tries"}.`
                  : meter.N === 1 ? "Below the 95% bar on a single try. Try other settings and watch what searching does to the odds." : `Below the 95% bar: after ${meter.N} tries, luck alone could explain the best result.`}
              </p>
              {mode === "expert" && <p className="fine">Expected best Sharpe from {meter.N} unskilled trials: {num(meter.hurdle)} (annualised). Variance of your trial Sharpes drives the penalty. Measured from each version’s own start date, so the published rule’s PSR differs slightly from the fixed common window used above.</p>}
            </div>
          </div>
          <details className="data-table"><summary>Your trials</summary>
            <ul className="trial-list">{trials.map(t => <li key={t.key}><span>{t.label}</span><strong>{num(t.sharpeTbill)}</strong></li>)}</ul>
          </details>
        </div>
      )}
    </Chapter>
  );
}

const fmtMaybe = (v: number | null) => (v == null ? "—" : spct(v, 1));

function MeterBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="gauge">
      <span className="stat-label">{label}</span>
      <div className="gauge-track" role="meter" aria-valuemin={0} aria-valuemax={1} aria-valuenow={value} aria-label={label}>
        <span className="gauge-fill" style={{ width: `${value * 100}%` }} />
        <span className="gauge-mark" style={{ left: "95%" }} />
      </div>
      <div className="gauge-foot"><strong>{pct(value, 0)}</strong></div>
    </div>
  );
}

function Slider({ id, label, value, min, max, step, unit, display, hint, onChange }: { id: string; label: string; value: number; min: number; max: number; step: number; unit?: string; display?: string; hint?: string; onChange: (v: number) => void }) {
  return (
    <div className="lab-slider">
      <label htmlFor={id}><span>{label}</span><strong>{display ?? `${value} ${unit ?? ""}`}</strong></label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />
      {hint && <span className="fine">{hint}</span>}
    </div>
  );
}
