"use client";

import { useState, type CSSProperties } from "react";
import type { SiteData } from "@/lib/site-data";
import { Chapter, CountUp, DataTable, Stat, Txt, longDate, num, pct, spct, usd, useInView, useMode, useMotion } from "./ui";

// ---------------------------------------------------------------------------
// What it did not do — honest limits, with the year-by-year record
// ---------------------------------------------------------------------------
export function Honesty({ data }: { data: SiteData }) {
  const { honesty } = data.copy.chapters;
  const mode = useMode();
  const years = data.years.filter(y => !y.partial);
  const max = Math.max(...years.map(y => Math.abs(y.strategy - y.agg)));
  const [hover, setHover] = useState<number | null>(null);
  const shown = years.find(y => y.year === hover);
  const motion = useMotion();
  const [bars, seen] = useInView<HTMLDivElement>(0.4);
  return (
    <Chapter id="honesty" n="06" title={honesty.title}>
      <div className="split">
        <ul className="limits">{honesty.points.map((p, i) => <li key={i}><Txt c={p} /></li>)}</ul>
        <div className="panel">
          <h3 className="panel-title">Year by year: did the rule beat the bond market?</h3>
          <div className={`year-bars${seen || !motion ? " in" : ""}`} ref={bars} role="group" aria-label="Rule minus bond market return, each calendar year">
            {years.map((y, i) => {
              const d = y.strategy - y.agg;
              const h = (Math.abs(d) / max) * 50;
              return (
                <button type="button" key={y.year} className="year-col"
                  onPointerEnter={() => setHover(y.year)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(y.year)} onBlur={() => setHover(null)}>
                  <span className={`year-bar ${d >= 0 ? "pos" : "neg"}`} style={{ height: `${h}%`, top: d >= 0 ? `${50 - h}%` : "50%", "--i": i } as CSSProperties} />
                  <span className="year-label" aria-hidden="true">{String(y.year).slice(2)}</span>
                  <span className="sr-only">{y.year}: rule {spct(y.strategy)}, bond market {spct(y.agg)}</span>
                </button>
              );
            })}
            <span className="year-zero" aria-hidden="true" />
          </div>
          <p className="fine" aria-live="polite">
            {shown ? `${shown.year}: the rule ${spct(shown.strategy)}, the bond market ${spct(shown.agg)}.` : "Up: the rule did better that year. Down: the bond market did. Hover or tab to a year."}
          </p>
          <div className="stat-grid">
            <Stat label="Per year, after inflation" value={spct(data.stats.strategy.realCagr, mode === "expert" ? 2 : 1)} note={`Cash: ${spct(data.stats.cash.realCagr, mode === "expert" ? 2 : 1)}`} />
            <Stat label="Reward for risk vs cash" value={num(data.stats.strategy.sharpeTbill ?? 0)} note={`Bond market: ${num(data.stats.agg.sharpeTbill ?? 0)}`} />
          </div>
          <DataTable caption="Calendar-year returns" head={["Year", "The rule", "Bond market", "Difference"]}
            rows={years.map(y => [y.year, spct(y.strategy), spct(y.agg), spct(y.strategy - y.agg)])} />
        </div>
      </div>
    </Chapter>
  );
}

// ---------------------------------------------------------------------------
// Is it real, or luck?
// ---------------------------------------------------------------------------
function Gauge({ value, label, note }: { value: number; label: string; note: string }) {
  const motion = useMotion();
  const [ref, seen] = useInView<HTMLDivElement>(0.6);
  return (
    <div className="gauge" ref={ref}>
      <span className="stat-label">{label}</span>
      <div className="gauge-track" role="meter" aria-valuemin={0} aria-valuemax={1} aria-valuenow={value} aria-label={label}>
        <span className="gauge-fill slow" style={{ width: `${(seen || !motion ? value : 0) * 100}%` }} />
        <span className="gauge-mark" style={{ left: "95%" }} title="0.95: the usual bar for “proven”" />
        <span className="gauge-mark-label" style={{ left: "95%" }} aria-hidden="true">95%</span>
      </div>
      <div className="gauge-foot"><strong><CountUp text={pct(value, 0)} duration={1400} /></strong><span>{note}</span></div>
    </div>
  );
}

export function Evidence({ data }: { data: SiteData }) {
  const { evidence } = data.copy.chapters;
  const mode = useMode();
  const t = data.timing;
  const finals = t.variants.map(v => v.final);
  const lo = Math.min(...finals, t.blended.final) * 0.995;
  const hi = Math.max(...finals, t.blended.final) * 1.005;
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const [hover, setHover] = useState<number | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const chosen = t.variants.findIndex(v => v.offset === 0);
  const shown = hover != null ? t.variants[hover] : pick != null ? t.variants[pick] : null;
  const active = hover ?? pick;
  const r = data.robustness;
  const motion = useMotion();
  const [strip, stripSeen] = useInView<HTMLDivElement>(0.5);
  return (
    <Chapter id="evidence" n="07" title={evidence.title}>
      <div className="cols-2">
        <div className="panel">
          <h3 className="panel-title">The recent years, looked at on their own</h3>
          <Txt c={evidence.holdout} />
          <div className="stat-grid">
            <Stat label={`The rule, ${data.holdout.start.slice(0, 4)}–${data.holdout.end.slice(0, 4)}`} value={`${pct(data.holdout.strategy.cagr, mode === "expert" ? 2 : 1)} / yr`} note={`worst fall ${pct(data.holdout.strategy.mdd, 1)}`} />
            <Stat label="Bond market" value={`${pct(data.holdout.agg.cagr, mode === "expert" ? 2 : 1)} / yr`} note={`worst fall ${pct(data.holdout.agg.mdd, 1)}`} />
          </div>
        </div>
        <div className="panel">
          <h3 className="panel-title">How sure can we be?</h3>
          <Txt c={evidence.confidence} />
          <Gauge value={r.psr} label={mode === "expert" ? "PSR: P(true Sharpe vs T-bills > 0)" : "Chance it truly beats cash"} note="single test" />
          <Gauge value={r.dsr6} label={mode === "expert" ? `Deflated Sharpe, ${r.configs} trials` : `Same, allowing for ${r.configs} versions tried`} note="after the multiple-testing penalty" />
          {mode === "expert" && <p className="fine">CSCV probability of backtest overfitting {num(r.pbo)} over {r.splits.toLocaleString("en-US")} splits. Marker at 0.95.</p>}
        </div>
      </div>
      <div className="panel">
        <h3 className="panel-title">Did I pick a lucky trading day?</h3>
        <Txt c={evidence.timing} />
        <div className={`strip${stripSeen || !motion ? " in" : ""}`} ref={strip} aria-hidden="true">
          <span className="strip-axis" />
          {t.variants.map((v, i) => (
            <span key={v.offset} className={`strip-dot${v.offset === 0 ? " chosen" : ""}${active === i ? " on" : ""}`} style={{ left: x(v.final), "--i": v.offset === 0 ? t.variants.length + 2 : i } as CSSProperties}
              onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onClick={() => setPick(i)} />
          ))}
          <span className="strip-blend" style={{ left: x(t.blended.final) }} />
          <span className="strip-tick lo" style={{ left: x(Math.min(...finals)) }}>{usd(Math.min(...finals))}</span>
          <span className="strip-tick hi" style={{ left: x(Math.max(...finals)) }}>{usd(Math.max(...finals))}</span>
        </div>
        <label className="strip-pick">
          <span>Try each trading day</span>
          <input type="range" min={0} max={t.variants.length - 1} step={1} value={pick ?? chosen}
            aria-valuetext={`${t.variants[pick ?? chosen].label}: ${usd(t.variants[pick ?? chosen].final)}`}
            onChange={e => setPick(Number(e.target.value))} />
        </label>
        <p className="fine" aria-live="polite">
          {shown ? `${shown.label}: ${usd(shown.final)}, ${pct(shown.cagr, 2)} a year, worst fall ${pct(shown.mdd, 1)}, 2022 ${spct(shown.r2022, 1)}.`
            : `Blue dot: the last trading day (the one used). Grey dots: every other day. Diamond: money split across all days (${usd(t.blended.final)}). From ${longDate(t.start)}.`}
        </p>
        <DataTable caption="The rule on each possible trading day" head={["Trading day", "$10,000 became", "Per year", "Worst fall", "2022"]}
          rows={t.variants.map(v => [v.label, usd(v.final), pct(v.cagr, 2), pct(v.mdd, 1), spct(v.r2022, 1)])} />
      </div>
      <div className="panel callout">
        <Txt c={evidence.meter} />
        <a className="button small" href="#lab">Open the lab</a>
      </div>
    </Chapter>
  );
}
