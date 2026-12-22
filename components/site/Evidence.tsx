"use client";

import { Fragment, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { SiteData } from "@/lib/site-data";
import { Chapter, CountUp, DataTable, Stat, Txt, longDate, monthYear, num, pct, spct, usd, useInView, useMode, useMotion } from "./ui";

// ---------------------------------------------------------------------------
// What it did not do — honest limits, with the year-by-year record
// ---------------------------------------------------------------------------
export function Honesty({ data }: { data: SiteData }) {
  const { honesty } = data.copy.chapters;
  const mode = useMode();
  const years = data.years.filter(y => !y.partial);
  const max = Math.max(...years.map(y => Math.abs(y.strategy - y.agg)));
  const [sel, setSel] = useState<number | null>(null);
  const shown = sel == null ? null : years[sel];
  const motion = useMotion();
  const [bars, seen] = useInView<HTMLDivElement>(0.4);
  const describe = (y: (typeof years)[number]) => `${y.year}: the rule ${spct(y.strategy)}, the bond market ${spct(y.agg)}`;
  // One large target: point anywhere over the chart, or focus it and use the arrow keys.
  const pick = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setSel(Math.min(years.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * years.length))));
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (e.key === "Home" || e.key === "End") { e.preventDefault(); setSel(e.key === "Home" ? 0 : years.length - 1); return; }
    if (!step) return;
    e.preventDefault();
    setSel(k => Math.min(years.length - 1, Math.max(0, (k ?? years.length - 1) + step)));
  };
  const current = years[sel ?? years.length - 1];
  return (
    <Chapter id="honesty" n="06" title={honesty.title}>
      <div className="split">
        <ul className="limits">{honesty.points.map((p, i) => <li key={i}><Txt c={p} /></li>)}</ul>
        <div className="panel">
          <h3 className="panel-title">Year by year: did the rule beat the bond market?</h3>
          <div className={`year-bars${seen || !motion ? " in" : ""}`} ref={bars} role="slider" tabIndex={0}
            aria-label="Rule minus bond market return, by calendar year" aria-valuemin={years[0].year} aria-valuemax={years[years.length - 1].year}
            aria-valuenow={current.year} aria-valuetext={describe(current)}
            onPointerMove={pick} onPointerDown={pick} onPointerLeave={e => { if (e.pointerType === "mouse") setSel(null); }} onKeyDown={onKey} onBlur={() => setSel(null)}>
            {years.map((y, i) => {
              const d = y.strategy - y.agg;
              const h = (Math.abs(d) / max) * 50;
              return (
                <span key={y.year} className={`year-col${i === sel ? " on" : ""}`} aria-hidden="true">
                  <span className={`year-bar ${d >= 0 ? "pos" : "neg"}`} style={{ height: `${h}%`, top: d >= 0 ? `${50 - h}%` : "50%", "--i": i } as CSSProperties} />
                  <span className="year-label">{String(y.year).slice(2)}</span>
                </span>
              );
            })}
            <span className="year-zero" aria-hidden="true" />
          </div>
          <p className="fine" aria-hidden="true">
            {shown ? `${describe(shown)}.` : "Up: the rule did better that year. Down: the bond market did. Point at a year, or focus the chart and use the arrow keys."}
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
  const expert = useMode() === "expert";
  const r = data.robustness;
  const t = data.timing;
  const chosen = t.variants.find(v => v.offset === 0)!;
  const rank = t.variants.filter(v => v.final > chosen.final).length + 1;
  const real = data.settings.panels.real;
  const confidence = (
    <div className="panel">
      <h3 className="panel-title">How sure can we be?</h3>
      <Txt c={evidence.confidence} />
      <Gauge value={r.psr} label={expert ? "PSR: P(true Sharpe over T-bills > 0)" : "Chance it truly beats cash"} note="single test" />
      <Gauge value={r.dsr} label={expert ? `Deflated Sharpe, ${r.trials} trials` : `Same, allowing for all ${r.trials} versions run`} note="after the multiple-testing penalty" />
      {expert && <p className="fine">CSCV probability of backtest overfitting {num(r.pbo)} across all {r.trials} settings ({r.splits.toLocaleString("en-US")} splits); {num(r.pboShortlist)} across the {r.shortlist} examined before publication. Marker at 0.95.</p>}
    </div>
  );
  if (!expert) {
    return (
      <Chapter id="evidence" n="07" title={evidence.title}>
        <div className="split">
          {confidence}
          <div className="checks">
            <div className="card">
              <h3>A lucky trading day?</h3>
              <Txt c={evidence.timing} />
              <Stat label="The day I use, out of every possible day" value={`${rank} of ${t.variants.length}`} note={`final values ${usd(Math.min(...t.variants.map(v => v.final)))} to ${usd(Math.max(...t.variants.map(v => v.final)))}`} />
            </div>
            <div className="card">
              <h3>Lucky settings?</h3>
              <Txt c={evidence.settings} />
              <Stat label={`Settings ahead of short bonds, of ${real.cells.length}`} value={pct(real.shareAhead, 0)} note={`since ${real.start.slice(0, 4)}`} />
            </div>
            <p className="fine"><a href="#lab">Test your own version in the lab <span aria-hidden="true">→</span></a></p>
          </div>
        </div>
      </Chapter>
    );
  }
  return (
    <Chapter id="evidence" n="07" title={evidence.title}>
      <div className="cols-2">
        {confidence}
        <div className="panel">
          <h3 className="panel-title">The recent sub-period, on its own</h3>
          <Txt c={evidence.holdout} />
          <div className="stat-grid">
            <Stat label={`The rule, ${longDate(data.holdout.start)} on`} value={`${pct(data.holdout.strategy.cagr, 2)} / yr`} note={`worst fall ${pct(data.holdout.strategy.mdd, 1)}`} />
            <Stat label="Bond market" value={`${pct(data.holdout.agg.cagr, 2)} / yr`} note={`worst fall ${pct(data.holdout.agg.mdd, 1)}`} />
          </div>
        </div>
      </div>
      <TimingStrip data={data} />
      <SettingsMap data={data} />
      <div className="panel callout">
        <Txt c={evidence.meter} />
        <a className="button small" href="#lab">Open the lab</a>
      </div>
    </Chapter>
  );
}

// ---------------------------------------------------------------------------
// Every possible trading day of the month (technical report)
// ---------------------------------------------------------------------------
function TimingStrip({ data }: { data: SiteData }) {
  const { evidence } = data.copy.chapters;
  const t = data.timing;
  const finals = t.variants.map(v => v.final);
  const lo = Math.min(...finals, t.blended.final) * 0.995;
  const hi = Math.max(...finals, t.blended.final) * 1.005;
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const [pick, setPick] = useState<number | null>(null);
  const chosen = t.variants.findIndex(v => v.offset === 0);
  const shown = pick != null ? t.variants[pick] : null;
  return (
    <div className="panel">
      <h3 className="panel-title">Every possible trading day</h3>
      <Txt c={evidence.timing} />
      <div className="strip in" aria-hidden="true">
        <span className="strip-axis" />
        {t.variants.map((v, i) => (
          <span key={v.offset} className={`strip-dot${v.offset === 0 ? " chosen" : ""}${pick === i ? " on" : ""}`} style={{ left: x(v.final) }} />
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
          : `Large dot: the last trading day (the one used). Small dots: every other day. Diamond: money split across all days (${usd(t.blended.final)}). All from ${longDate(t.start)}.`}
      </p>
      <DataTable caption="The rule on each possible trading day" head={["Trading day", "$10,000 became", "Per year", "Worst fall", "2022", "Sharpe over T-bills"]}
        rows={t.variants.map(v => [v.label, usd(v.final), pct(v.cagr, 2), pct(v.mdd, 1), spct(v.r2022, 1), num(v.sharpeTbill)])} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Did I pick lucky settings? Every look-back × volatility window, both periods.
// ---------------------------------------------------------------------------
function SettingsMap({ data }: { data: SiteData }) {
  const { evidence } = data.copy.chapters;
  const mode = useMode();
  const motion = useMotion();
  const S = data.settings;
  const [panel, setPanel] = useState<"real" | "before">("real");
  const base = { m: data.meta.momentum, v: data.meta.volatility };
  const [sel, setSel] = useState(base);
  const P = S.panels[panel];
  const maxAbs = Math.max(...Object.values(S.panels).flatMap(p => p.cells.map(c => Math.abs(c.vsShort))));
  const cell = (m: number, v: number) => P.cells.find(c => c.momentum === m && c.volatility === v)!;
  const chosen = cell(sel.m, sel.v);
  const [ref, seen] = useInView<HTMLDivElement>(0.3);
  const digits = mode === "expert" ? 2 : 1;
  const describe = (c: typeof chosen) =>
    `Trend look-back ${c.momentum} days, volatility window ${c.volatility} days: ${pct(c.cagr, 2)} a year against ${pct(P.shortCagr, 2)} for short bonds (${spct(c.vsShort, 2)}), worst fall ${pct(c.mdd, 1)}, reward for risk vs cash ${num(c.sharpe)}.`;
  const label = (p: "real" | "before") => `${monthYear(S.panels[p].start)}–${monthYear(S.panels[p].end)} · ${p === "real" ? "real funds" : "rebuilt"}`;
  return (
    <div className="panel">
      <h3 className="panel-title">Every setting of the two look-back windows</h3>
      <Txt c={evidence.settings} />
      <div className="smap-head">
        <div className="segmented" role="group" aria-label="Period">
          {(["real", "before"] as const).map(p => <button key={p} type="button" aria-pressed={panel === p} onClick={() => setPanel(p)}>{label(p)}</button>)}
        </div>
        <span className="fine" style={{ margin: 0 }}>{pct(P.shareAhead, 0)} of settings ahead of short bonds · the published 60/20 ranks {P.baselineRank} of {P.cells.length} by Sharpe</span>
      </div>
      <div className={`smap${seen || !motion ? " in" : ""}`} ref={ref} style={{ "--cols": S.volatility.length } as CSSProperties}
        role="group" aria-label={`Growth per year minus short bonds, ${label(panel)}; rows: trend look-back, columns: volatility window`}>
        <span className="corner" aria-hidden="true">look-back ↓ · volatility →</span>
        {S.volatility.map(v => <span key={v} className="axis" aria-hidden="true">{v}d</span>)}
        {S.momentum.map((m, r) => (
          <Fragment key={m}>
            <span className="axis row" aria-hidden="true">{m}d</span>
            {S.volatility.map((v, k) => {
              const c = cell(m, v);
              const share = Math.round(6 + (Math.abs(c.vsShort) / maxAbs) * 52);
              const tone = c.vsShort >= 0 ? "var(--div-pos)" : "var(--div-neg)";
              const isBase = m === base.m && v === base.v;
              return (
                <button key={v} type="button" className={isBase ? "base" : undefined} aria-pressed={sel.m === m && sel.v === v}
                  style={{ background: `color-mix(in srgb, ${tone} ${share}%, transparent)`, "--d": `${(r + k) * 45}ms` } as CSSProperties}
                  onClick={() => setSel({ m, v })} onPointerEnter={() => setSel({ m, v })}>
                  <span className="sr-only">Look-back {m} days, volatility {v} days{isBase ? " (the published setting)" : ""}: </span>{spct(c.vsShort, digits).replace("%", "")}<span className="pct">%</span>
                </button>
              );
            })}
          </Fragment>
        ))}
      </div>
      <p className="smap-caption" aria-hidden="true">
        <span><span className="sw" style={{ background: "color-mix(in srgb, var(--div-pos) 50%, transparent)" }} />ahead of short bonds</span>
        <span><span className="sw" style={{ background: "color-mix(in srgb, var(--div-neg) 50%, transparent)" }} />behind</span>
        <span><span className="sw" style={{ boxShadow: "inset 0 0 0 2px var(--text-primary)" }} />the published 60/20 setting</span>
      </p>
      <p className="fine" aria-live="polite">{describe(chosen)}</p>
      <DataTable caption={`Every setting, ${label(panel)}`} head={["Look-back", "Volatility window", "Per year", "Vs short bonds", "Worst fall", "Sharpe vs T-bills"]}
        rows={P.cells.map(c => [`${c.momentum} days`, `${c.volatility} days`, pct(c.cagr, 2), spct(c.vsShort, 2), pct(c.mdd, 1), num(c.sharpe)])} />
    </div>
  );
}
