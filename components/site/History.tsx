"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { LongKey, SiteData } from "@/lib/site-data";
import { useSeries } from "./series";
import { Chapter, COLOR, DataTable, Figure, LegendKey, longDate, monthYear, num, pct, spct, Stat, TipBody, Txt, usd, usdK, useInView, useMode, useMotion } from "./ui";

const NOTE = { fontSize: 11, fill: "var(--text-tertiary)", fontFamily: "var(--mono)" };

type Key = "strategy" | "shy" | "ief" | "tlt";
const KEYS: Key[] = ["strategy", "shy", "ief", "tlt"];
const NAME: Record<LongKey, string> = {
  strategy: "The rule", shy: "Short bonds", ief: "Medium bonds", tlt: "Long bonds", static_mix: "Fixed mix", cash: "Cash",
};
const COL: Record<Key | "cash", string> = { strategy: COLOR.strategy, shy: "var(--hist-short)", ief: "var(--hist-mid)", tlt: "var(--hist-long)", cash: COLOR.cash };
const LOG_TICKS = [10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000];

export function History({ data }: { data: SiteData }) {
  const c = data.copy.chapters.history;
  const L = data.long;
  const mode = useMode();
  const motion = useMotion();
  const expert = mode === "expert";
  const S = useSeries("history");
  const rows = useMemo(() => (S?.growth ?? []).map((g, t) => ({ ...g, t })), [S]);
  const n = rows.length;
  const indexOf = (iso: string) => {
    const k = rows.findIndex(r => r.date >= iso.slice(0, 7));
    return k < 0 ? n - 1 : k;
  };
  const rising = L.eras.filter(e => e.id !== "falling").map(e => ({ ...e, a: indexOf(e.start), b: indexOf(e.end) }));
  const split = indexOf(data.meta.start);
  const yMax = rows.length ? Math.max(...rows.map(r => Math.max(r.strategy, r.shy, r.ief, r.tlt))) : 200_000;
  const ticks = LOG_TICKS.filter(v => v <= yMax * 1.25);
  const yTop = Math.max(yMax * 1.12, ticks[ticks.length - 1] * 1.05);
  const xTicks = rows.filter(r => r.date.slice(5, 7) === "01" && Number(r.date.slice(0, 4)) % 10 === 0).map(r => r.t);
  const xFormat = (t: number) => rows[t]?.date.slice(0, 4) ?? "";
  const [only, setOnly] = useState<Key | null>(null);
  const width = (k: Key) => (k === "strategy" ? 2.75 : 1.75);
  const before = L.before.series;

  const stressMax = Math.max(...L.stress.flatMap(s => KEYS.map(k => Math.abs(s.returns[k]))));
  const [stressRef, stressSeen] = useInView<HTMLDivElement>(0.3);

  const dur = (S?.durationReal ?? []).map((d, t) => ({ ...d, t }));
  const durTicks = dur.filter(d => d.date.endsWith("-01") && Number(d.date.slice(0, 4)) % 4 === 0).map(d => d.t);

  return (
    <Chapter id="history" n="08" title={c.title}>
      <Txt c={c.intro} className="lede" />
      <div className="panel">
        <h3 className="panel-title">$10,000 from {monthYear(L.before.start)}, on a ratio scale</h3>
        <div className="history-head">
          <LegendKey items={KEYS.map(k => ({ label: NAME[k], color: COL[k], muted: only != null && only !== k }))} />
          <div className="segmented" role="group" aria-label="Highlight one line">
            {KEYS.map(k => <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(only === k ? null : k)}>{NAME[k]}</button>)}
          </div>
        </div>
        <div className="chart" style={{ height: 380 }}>
          {rows.length > 0 && <Figure spec={{
            data: rows, margin: { top: 22, right: 20, left: 4, bottom: 0 },
            areas: rising.map((e, i) => ({ id: e.id, x1: e.a, x2: e.b, label: { value: "Rates rising", position: i === 0 ? "insideTopLeft" : "insideBottomRight", ...NOTE } })),
            rules: [{ id: "split", x: split, stroke: "var(--text-tertiary)", dash: "3 4", label: { value: "Original test →", position: "insideBottomLeft", ...NOTE } }],
            x: { key: "t", numeric: true, domain: [0, n - 1], ticks: xTicks, format: t => xFormat(Number(t)) },
            y: { log: true, domain: [8_000, yTop], ticks, format: usdK, width: 56 },
            cursor: true,
            tip: label => {
              const row = rows[Number(label)];
              return <TipBody title={`${monthYear(row.date)} · 10-yr rate ${row.y10.toFixed(2)}%`} rows={KEYS.map(k => ({ name: NAME[k], value: usd(row[k]), color: COL[k] }))} />;
            },
            lines: KEYS.map(k => ({ key: k, color: COL[k], width: width(k), opacity: only == null || only === k ? 1 : 0.18, animate: motion ? { duration: 2600, easing: "ease-out" } : undefined })),
          }} />}
        </div>
        <div className="chart" style={{ height: 120 }}>
          {rows.length > 0 && <Figure spec={{
            data: rows, margin: { top: 6, right: 20, left: 4, bottom: 0 },
            areas: rising.map(e => ({ id: e.id, x1: e.a, x2: e.b })),
            x: { key: "t", numeric: true, domain: [0, n - 1], ticks: xTicks, format: t => xFormat(Number(t)) },
            y: { domain: [0, 16], ticks: [0, 5, 10, 15], format: v => `${v}%`, width: 56 },
            lines: [{ key: "y10", color: "var(--series-2)", width: 1.5, animate: motion ? { duration: 2600 } : undefined }],
          }} />}
        </div>
        <p className="fine">
          Below: the 10-year Treasury rate. Shaded: the long stretches of rising rates.{" "}
          {expert ? `Month-end values of the rebuilt funds, log scale; the rule is net of ${data.meta.costBps} bp per trade.` : "Each step up the scale doubles or more than doubles the money, so equal slopes mean equal growth rates."}
        </p>
        {expert && <div className="callout panel history-check"><Txt c={c.check} /></div>}
      </div>

      <div className="cols-2">
        <div className="card">
          <h3>Small falls, again</h3>
          <Txt c={c.falls} />
          <div className="stat-grid">
            <Stat label="Rule's worst fall" value={pct(before.strategy.mdd, 1)} note={`${L.before.start.slice(0, 4)}–${L.before.end.slice(0, 4)}`} tone="good" />
            <Stat label="Long bonds' worst fall" value={pct(before.tlt.mdd, 1)} note={`Medium: ${pct(before.ief.mdd, 1)}`} tone="bad" />
          </div>
        </div>
        <div className="card">
          <h3>But short bonds did as well</h3>
          <Txt c={c.short} />
          <div className="stat-grid">
            <Stat label="The rule, per year" value={pct(before.strategy.cagr, 2)} note={`worst fall ${pct(before.strategy.mdd, 1)}`} />
            <Stat label="Short bonds, per year" value={pct(before.shy.cagr, 2)} note={`worst fall ${pct(before.shy.mdd, 1)}`} />
          </div>
        </div>
      </div>

      {expert && (<>
      <div className="panel">
        <h3 className="panel-title">Rising rates, falling rates</h3>
        <Txt c={c.eras} />
        <div className="cols-3">
          {L.eras.map(e => (
            <div key={e.id} className="card stats-card era">
              <h4 className="era-title">{e.label}</h4>
              <p className="era-dates">{monthYear(e.start)} → {monthYear(e.end)} · 10-yr rate {e.yieldFrom.toFixed(1)}% → {e.yieldTo.toFixed(1)}%</p>
              {(["strategy", "shy", "tlt", "cash"] as LongKey[]).map(k => (
                <div key={k} className="stat-line"><span><span className="dot" style={{ background: COL[k as Key | "cash"] }} />{NAME[k]}</span>
                  <strong>{pct(e.series[k].cagr, expert ? 2 : 1)} / yr</strong>
                  <small>{e.series[k].mdd > -0.0005 ? "never fell" : `worst fall ${pct(e.series[k].mdd, 1)}`}</small></div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        <h3 className="panel-title">The {L.stress.length} sharpest rate shocks</h3>
        <Txt c={c.stress} />
        <div className={`stress-grid${stressSeen || !motion ? " in" : ""}`} ref={stressRef}>
          {L.stress.map((s, j) => (
            <div key={s.id} className="stress-card">
              <h4>{s.label}</h4>
              <p className="era-dates">{monthYear(s.start)} → {monthYear(s.end)} · {s.yieldFrom.toFixed(1)}% → {s.yieldTo.toFixed(1)}%</p>
              <div className="bars compact" role="list" aria-label={`${s.label}: returns`}>
                {KEYS.map((k, i) => {
                  const v = s.returns[k];
                  const w = (Math.abs(v) / stressMax) * 50;
                  return (
                    <div className="bar-row" role="listitem" key={k}>
                      <span className="bar-name"><span className="dot" style={{ background: COL[k] }} />{NAME[k]}</span>
                      <span className="bar-track"><span className={`bar-fill ${v < 0 ? "neg" : "pos"}`} style={{ background: COL[k], width: `${w}%`, left: v < 0 ? `${50 - w}%` : "50%", "--d": `${j * 90 + i * 70}ms` } as CSSProperties} /><span className="impact-zero" /></span>
                      <strong>{spct(v, 1)}</strong>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <DataTable caption="Rate shocks: total return from the 10-year rate's low to its high" head={["Shock", "From", "To", "10-yr rate", "The rule", "Short", "Medium", "Long", "Cash"]}
          rows={L.stress.map(s => [s.label, longDate(s.start), longDate(s.end), `${s.yieldFrom.toFixed(2)}% → ${s.yieldTo.toFixed(2)}%`, spct(s.returns.strategy), spct(s.returns.shy), spct(s.returns.ief), spct(s.returns.tlt), spct(s.returns.cash)])} />
      </div>

      <div className="cols-2">
        <div className="panel">
          <h3 className="panel-title">How sensitive to interest rates?</h3>
          <Txt c={c.duration} />
          <div className="chart" style={{ height: 200 }}>
            {dur.length > 0 && <Figure spec={{
              data: dur, margin: { top: 10, right: 16, left: 0, bottom: 0 },
              x: { key: "t", numeric: true, domain: [0, dur.length - 1], ticks: durTicks, format: t => dur[Number(t)]?.date.slice(0, 4) ?? "" },
              y: { domain: [0, 8], ticks: [0, 2, 4, 6, 8], format: v => `${v}y`, width: 40 },
              rules: [
                { id: "ief", y: L.duration.real.fundAverage.IEF, stroke: "var(--hist-mid)", dash: "4 4", label: { value: `Medium bonds ${L.duration.real.fundAverage.IEF.toFixed(1)}y`, position: "insideTopRight", fontSize: 11, fill: "var(--text-secondary)" } },
                { id: "shy", y: L.duration.real.fundAverage.SHY, stroke: "var(--hist-short)", dash: "4 4", label: { value: `Short bonds ${L.duration.real.fundAverage.SHY.toFixed(1)}y`, position: "insideBottomRight", fontSize: 11, fill: "var(--text-secondary)" } },
              ],
              tip: label => {
                const row = dur[Number(label)];
                return <TipBody title={monthYear(`${row.date}-01`)} rows={[{ name: "Rule's duration", value: `${row.rule.toFixed(2)} years`, color: COLOR.strategy }]} />;
              },
              lines: [{ key: "rule", color: COLOR.strategy, width: 2, animate: motion ? { duration: 1600 } : undefined }],
            }} />}
          </div>
          <p className="fine">The rule’s holdings, month by month since {data.meta.start.slice(0, 4)}, in years of duration: roughly the % lost if rates rose one point.</p>
        </div>
        <div className="panel">
          <h3 className="panel-title">What if trading cost more?</h3>
          <Txt c={c.costs} />
          <div className="stat-grid">
            <Stat label={`Break-even cost, ${data.meta.start.slice(0, 4)}–${data.meta.end.slice(0, 4)}`} value={L.costs.real.breakEvenShy == null ? "—" : `${num(L.costs.real.breakEvenShy, 1)} bp`} note={`assumed: ${data.meta.costBps} bp`} tone="good" />
            <Stat label={`Break-even cost, ${L.before.start.slice(0, 4)}–${L.before.end.slice(0, 4)}`} value={L.costs.before.breakEvenShy == null ? "—" : `${num(L.costs.before.breakEvenShy, 1)} bp`} note={`traded ${num(L.costs.before.turnover, 1)}× a year`} tone="bad" />
          </div>
        </div>
      </div>

      </>)}
      <div className="panel callout"><Txt c={c.verdict} /></div>
      <DataTable caption={`Calendar-year returns, ${L.years[0].year}–${L.years[L.years.length - 1].year} (rebuilt funds)`} head={["Year", "The rule", "Short", "Medium", "Long", "10-yr rate change"]}
        rows={L.years.map(y => [y.year, spct(y.strategy), spct(y.shy), spct(y.ief), spct(y.tlt), `${y.yield_change > 0 ? "+" : y.yield_change < 0 ? "−" : ""}${Math.abs(y.yield_change).toFixed(2)} pts`])} />
    </Chapter>
  );
}
