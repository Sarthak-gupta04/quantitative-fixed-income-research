// Server-side loader for the story site: reads public/data, renders the copy
// against it, and trims every dataset to what the page needs. Large datasets
// (engine prices, game rounds) are fetched by the browser only when used.
import { promises as fs } from "fs";
import path from "path";
import { buildContext, renderAll } from "@/lib/content";
import * as site from "@/content/site";

const DATA = path.join(process.cwd(), "public", "data");
const read = async <T,>(name: string): Promise<T> => JSON.parse(await fs.readFile(path.join(DATA, name), "utf8")) as T;

export type SeriesKey = "strategy" | "agg" | "spy" | "cash";
export type Asset = "SHY" | "IEF" | "TLT";

export interface GrowthPoint { date: string; strategy: number; agg: number; spy: number; cash: number; inflation: number | null }
export interface SeriesStats { label: string; final: number; cagr: number; vol: number; mdd: number; sharpeTbill: number | null; realCagr: number }
export interface Episode {
  id: string; title: string; kind: string; rule: string; start_date: string; end_date: string; trading_days: number;
  returns: Record<SeriesKey, number>; max_drawdown: Record<SeriesKey, number>; average_allocation: Record<Asset, number>;
  ten_year_yield: { start: number; end: number; change_pp: number };
}
export type EpisodePath = ({ date: string } & Record<SeriesKey, number>)[];
export interface AltSeries { key: string; label: string; plain: string; hindsight: boolean; final: number; cagr: number; vol: number; mdd: number; sharpeTbill: number; r2022: number; growth: number[] }
export interface AltVersus { key: string; diff: number; ci: [number, number]; pAbove: number; ahead3y: number; ir: number }
export interface TimingVariant { offset: number; label: string; final: number; cagr: number; mdd: number; r2022: number; sharpeTbill: number }
export interface LongPoint { date: string; strategy: number; shy: number; ief: number; tlt: number; y10: number; duration: number | null }
export type LongKey = "strategy" | "shy" | "ief" | "tlt" | "static_mix" | "cash";
export interface LongPeriodStats { cagr: number; mdd: number; realCagr: number; sharpeTbill: number | null; worstYear: { year: number; return: number }; losingYears: number; years: number }
export interface LongHistory {
  eras: { id: string; label: string; start: string; end: string; yieldFrom: number; yieldTo: number; series: Record<LongKey, { cagr: number; mdd: number }> }[];
  stress: { id: string; label: string; start: string; end: string; yieldFrom: number; yieldTo: number; returns: Record<LongKey, number> }[];
  years: { year: number; strategy: number; shy: number; ief: number; tlt: number; yield_change: number }[];
  before: { start: string; end: string; series: Record<LongKey, LongPeriodStats> };
  versusShy: { diff: number; ci: [number, number]; pAbove: number };
  duration: { real: { average: number; fundAverage: Record<Asset, number> }; long: { average: number; fundAverage: Record<Asset, number> } };
  costs: { real: { breakEvenShy: number | null; turnover: number }; before: { breakEvenShy: number | null; turnover: number } };
  validation: { corr: number; cagrReal: number; cagrStandin: number; sameCall: number };
  maturities: Record<Asset, number>;
}
export interface SettingsCell { momentum: number; volatility: number; cagr: number; mdd: number; sharpe: number; vsShort: number }
export interface SettingsPanel { start: string; end: string; shortCagr: number; cells: SettingsCell[]; shareAhead: number; baselineRank: number }
export interface CarryRow {
  key: string; label: string; hindsight: boolean; final: number; cagr: number; vol: number; mdd: number; sharpe: number; duration: number | null;
  r2022: number | null; vsRule: { diff: number; ci: number[] } | null; vsShy: { diff: number; ci: number[] } | null;
}
export interface CarryPeriod { label: string; start: string; end: string; durationTarget: number; carryPositive: Record<"IEF" | "TLT", number>; rows: CarryRow[] }
export interface LiveMonth { month: string; signal: string; weights: Record<Asset, number>; rule: number; shy: number; agg: number; cash: number; days: number }
export interface LiveRecord { created: string; firstSignal: string; dataThrough: string; months: LiveMonth[];
  total: { rule: number; shy: number; agg: number; cash: number } | null; mtd: LiveMonth | null }
export interface CurvePoint { date: string; yields: (number | null)[]; slope_2s10s: number | null; inverted: boolean | null; recession: boolean | null; fed_funds: number | null }
/** What the curve chapter shows before its month-by-month history arrives: enough to render its text, timeline and jump list. */
export interface CurveTimeline {
  first: string; last: string; count: number; maxYield: number;
  slope: number[]; recessions: [number, number][]; moments: { label: string; at: number }[];
}

/**
 * Long chart series that only the browser draws (charts are not part of the server HTML). They are
 * kept out of the page data, which is sent inline and decoded before the page responds, and served
 * as static files that a chapter fetches when it nears the screen (see components/site/series.ts).
 */
export interface ChapterSeries {
  history: { growth: LongPoint[]; durationReal: { date: string; rule: number }[] };
  crises: Record<string, EpisodePath>;
  curve: CurvePoint[];
}
export type SeriesName = keyof ChapterSeries;
export const SERIES_NAMES: SeriesName[] = ["history", "crises", "curve"];

export interface SiteData {
  copy: Omit<typeof site, "claims">;
  growth: GrowthPoint[];
  stats: Record<SeriesKey, SeriesStats>;
  years: { year: number; partial: boolean; strategy: number; agg: number }[];
  episodes: Episode[];
  alternatives: { order: string[]; series: AltSeries[]; versus: AltVersus[]; dates: string[]; staticWeights: Record<Asset, number>; volMatchedFraction: number };
  timing: { variants: TimingVariant[]; blended: { final: number; cagr: number; mdd: number }; start: string };
  robustness: { psr: number; dsr: number; pbo: number; splits: number; sharpe: number; trials: number; shortlist: number; pboShortlist: number;
    byTrials: { trials: number; dsr: number; expected_max_sharpe_annualised: number }[] };
  holdout: { start: string; end: string; strategy: { cagr: number; mdd: number }; agg: { cagr: number; mdd: number } };
  curve: { tenors: string[]; tenorYears: number[]; latest: CurvePoint; timeline: CurveTimeline };
  funds: Record<Asset, { plainName: string; role: string; duration: number; r2022: number; cagr: number; mdd: number }>;
  latest: { date: string; weights: Record<Asset, number>; eligible: Record<Asset, boolean>; momentum: Record<Asset, number>; volatility: Record<Asset, number> };
  meta: { start: string; end: string; momentum: number; volatility: number; costBps: number; rebalances: number };
  long: LongHistory;
  settings: { momentum: number[]; volatility: number[]; panels: { real: SettingsPanel; before: SettingsPanel } };
  carry: { real: CarryPeriod; before: CarryPeriod };
  live: LiveRecord;
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function loadSiteData(): Promise<SiteData> {
  return (await loadAll()).page;
}

export async function loadSeries<K extends SeriesName>(name: K): Promise<ChapterSeries[K]> {
  return (await loadAll()).series[name];
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]; // as monthYear in components/site/ui

/**
 * The curve history in brief. Moments to jump to are found in the data: the start of each inversion
 * lasting three months or more, and the first month the fed funds rate sat at zero.
 */
function curveTimeline(months: CurvePoint[]): CurveTimeline {
  const label = (iso: string) => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
  const moments: CurveTimeline["moments"] = [];
  months.forEach((m, i) => {
    if (m.inverted && !months[i - 1]?.inverted && months.slice(i, i + 3).every(q => q.inverted)) moments.push({ label: `Inverted · ${label(m.date)}`, at: i });
  });
  const zero = months.findIndex(m => m.fed_funds != null && m.fed_funds < 0.25);
  if (zero >= 0) moments.push({ label: `Rates at zero · ${label(months[zero].date)}`, at: zero });
  moments.sort((a, b) => a.at - b.at);
  moments.push({ label: "Latest", at: months.length - 1 });
  const recessions: [number, number][] = [];
  months.forEach((m, i) => {
    if (!m.recession) return;
    const last = recessions[recessions.length - 1];
    if (last && last[1] === i - 1) last[1] = i; else recessions.push([i, i]);
  });
  return {
    first: months[0].date, last: months[months.length - 1].date, count: months.length,
    maxYield: Math.ceil(Math.max(...months.flatMap(m => m.yields.filter((v): v is number => v != null)))),
    slope: months.map(m => m.slope_2s10s ?? 0), recessions, moments,
  };
}

// One read of the research files per build (the pages and every series file share it).
let loaded: Promise<{ page: SiteData; series: ChapterSeries }> | null = null;
function loadAll() {
  if (process.env.NODE_ENV !== "production") return build();
  return (loaded ??= build());
}

async function build(): Promise<{ page: SiteData; series: ChapterSeries }> {
  const [metrics, crises, robustness, funds, summary, meta, holdout, researcherView, sensitivity, rebalanceLog, growth, alternatives, timing, curve, longHistory, settingsMap, carry, trackRecord] =
    await Promise.all([
      read<Json>("site/metrics.json"), read<Json>("site/crises.json"), read<Json>("site/robustness.json"), read<Json>("site/funds.json"),
      read<Json>("summary_stats.json"), read<Json>("meta.json"), read<Json>("holdout_analysis.json"), read<Json>("researcher_view.json"),
      read<Json>("sensitivity.json"), read<unknown[]>("rebalance_log.json"), read<Json>("site/growth.json"), read<Json>("site/alternatives.json"),
      read<Json>("site/timing.json"), read<Json>("site/curve.json"), read<Json>("site/long_history.json"), read<Json>("site/settings_map.json"),
      read<Json>("site/carry.json"), read<Json>("site/track_record.json"),
    ]);

  const context = buildContext({
    metrics, crises, robustness, funds, summary, meta, holdout, researcherView, sensitivity, alternatives, timing, longHistory, settingsMap,
    carry, trackRecord, rebalanceCount: rebalanceLog.length, startDollars: growth.meta.start_dollars,
  } as Parameters<typeof buildContext>[0]);
  const { claims: _claims, ...copySource } = site; // eslint-disable-line @typescript-eslint/no-unused-vars
  const copy = renderAll(copySource, context);

  const stats = Object.fromEntries((["strategy", "agg", "spy", "cash"] as SeriesKey[]).map(key => {
    const s = metrics.series[key];
    return [key, { label: s.label, final: s.final_value_of_10000, cagr: s.cagr, vol: s.annualized_volatility, mdd: s.max_drawdown,
      sharpeTbill: s.sharpe_tbill, realCagr: s.real.real_cagr }];
  })) as Record<SeriesKey, SeriesStats>;

  const order: string[] = alternatives.order;
  const altSeries: AltSeries[] = order.map(key => {
    const s = alternatives.series[key];
    return { key, label: s.label, plain: s.plain, hindsight: s.hindsight, final: s.final_value_of_10000, cagr: s.cagr,
      vol: s.annualized_volatility, mdd: s.max_drawdown, sharpeTbill: s.sharpe_tbill, r2022: s.episodes["2022"],
      growth: alternatives.growth.map((row: Json) => row[key]) };
  });
  const versus: AltVersus[] = Object.entries(alternatives.versus as Json).map(([key, v]) => ({
    key, diff: v.cagr_difference, ci: v.bootstrap.cagr_difference_ci95, pAbove: v.probability_information_ratio_above_zero,
    ahead3y: v.rolling_3y.share_strategy_ahead, ir: v.information_ratio,
  }));

  const tb = robustness.tbill_excess;
  const fundStats = Object.fromEntries((["SHY", "IEF", "TLT"] as Asset[]).map(a => {
    const f = funds.funds[a];
    return [a, { plainName: f.plain_name, role: f.plain_role, duration: f.facts.effective_duration_years, r2022: f.history.return_2022,
      cagr: f.history.cagr, mdd: f.history.max_drawdown }];
  })) as SiteData["funds"];
  const latest = researcherView.latest_signal;
  const round = (v: number, d = 6) => Number(v.toFixed(d));
  const periodStats = (series: Json) => Object.fromEntries(Object.entries(series).map(([k, v]: [string, Json]) => [k, {
    cagr: v.cagr, mdd: v.max_drawdown, realCagr: v.real_cagr, sharpeTbill: v.sharpe_tbill, worstYear: v.worst_year, losingYears: v.losing_years, years: v.years,
  }])) as Record<LongKey, LongPeriodStats>;
  const vsShy = longHistory.versus_before.shy;
  const history: ChapterSeries["history"] = {
    growth: longHistory.growth.map((g: Json) => ({ date: g.date, strategy: round(g.strategy, 0), shy: round(g.shy, 0), ief: round(g.ief, 0), tlt: round(g.tlt, 0), y10: g.y10, duration: g.duration == null ? null : round(g.duration, 2) })),
    durationReal: longHistory.duration.real_monthly.map((d: Json) => ({ date: d.date, rule: round(d.rule, 2) })),
  };
  const long: LongHistory = {
    eras: longHistory.eras.map((e: Json) => ({ id: e.id, label: e.label, start: e.start, end: e.end, yieldFrom: e.yield_from, yieldTo: e.yield_to,
      series: Object.fromEntries(Object.entries(e.series as Json).map(([k, v]: [string, Json]) => [k, { cagr: v.cagr, mdd: v.max_drawdown }])) })),
    stress: longHistory.stress.map((e: Json) => ({ id: e.id, label: e.label, start: e.start, end: e.end, yieldFrom: e.yield_from, yieldTo: e.yield_to, returns: e.returns })),
    years: longHistory.years,
    before: { start: longHistory.periods.before.start, end: longHistory.periods.before.end, series: periodStats(longHistory.periods.before.series) },
    versusShy: { diff: vsShy.cagr_difference, ci: vsShy.bootstrap.cagr_difference_ci95, pAbove: vsShy.probability_information_ratio_above_zero },
    duration: {
      real: { average: longHistory.duration.real.average, fundAverage: longHistory.duration.real.fund_average },
      long: { average: longHistory.duration.long.average, fundAverage: longHistory.duration.long.fund_average },
    },
    costs: {
      real: { breakEvenShy: longHistory.costs.real.break_even_bps_vs_shy, turnover: longHistory.costs.real.one_way_turnover_per_year },
      before: { breakEvenShy: longHistory.costs.before.break_even_bps_vs_shy, turnover: longHistory.costs.before.one_way_turnover_per_year },
    },
    validation: { corr: longHistory.validation.rule.monthly_correlation, cagrReal: longHistory.validation.rule.cagr_real,
      cagrStandin: longHistory.validation.rule.cagr_standin, sameCall: longHistory.validation.rule.same_defensive_call_share },
    maturities: longHistory.meta.maturities_years,
  };
  const settingsPanel = (p: Json): SettingsPanel => ({
    start: p.start, end: p.end, shortCagr: p.short_bonds_cagr, shareAhead: p.summary.share_ahead_of_short_bonds, baselineRank: p.summary.baseline_rank_by_sharpe,
    cells: p.cells.map((c: Json) => ({ momentum: c.momentum, volatility: c.volatility, cagr: c.cagr, mdd: c.max_drawdown, sharpe: c.sharpe_tbill, vsShort: c.vs_short_bonds })),
  });
  const hp = holdout.periods.holdout;
  const versusOf = (v: Json | undefined) => (v ? { diff: v.cagr_difference, ci: v.bootstrap.cagr_difference_ci95 } : null);
  const carryPeriod = (p: Json): CarryPeriod => ({
    label: p.label, start: p.start, end: p.end, durationTarget: p.duration_target_years, carryPositive: p.carry_positive_share,
    rows: Object.entries(p.series as Json).map(([key, v]: [string, Json]) => ({
      key, label: v.label, hindsight: v.hindsight, final: v.final_value_of_10000, cagr: v.cagr, vol: v.annualized_volatility, mdd: v.max_drawdown,
      sharpe: v.sharpe_tbill, duration: v.average_duration, r2022: v.return_2022 ?? null, vsRule: versusOf(p.versus_rule[key]), vsShy: versusOf(p.versus_shy[key]),
    })),
  });
  const liveMonth = (r: Json): LiveMonth => ({ month: r.month, signal: r.signal_date, weights: r.weights, rule: r.rule, shy: r.shy, agg: r.agg, cash: r.cash, days: r.trading_days });

  const series: ChapterSeries = {
    history,
    crises: Object.fromEntries(crises.episodes.map((e: Json) => [e.id, e.path])),
    curve: curve.monthly,
  };
  const page: SiteData = {
    copy,
    growth: growth.monthly,
    stats,
    years: metrics.calendar_years.map((y: Json) => ({ year: y.year, partial: y.partial, strategy: y.strategy, agg: y.agg })),
    episodes: crises.episodes.map(({ path: _path, ...e }: Json) => e), // eslint-disable-line @typescript-eslint/no-unused-vars
    alternatives: { order, series: altSeries, versus, dates: alternatives.growth.map((row: Json) => row.date),
      staticWeights: alternatives.meta.static_mix_weights, volMatchedFraction: alternatives.meta.agg_vol_matched_fraction },
    timing: {
      variants: timing.variants.map((v: Json) => ({ offset: v.offset, label: v.label, final: v.final_value_of_10000, cagr: v.cagr,
        mdd: v.max_drawdown, r2022: v.return_2022, sharpeTbill: v.sharpe_tbill })),
      blended: { final: timing.blended.final_value_of_10000, cagr: timing.blended.cagr, mdd: timing.blended.max_drawdown },
      start: timing.meta.common_start,
    },
    robustness: { psr: tb.psr_vs_zero, dsr: tb.dsr, pbo: tb.pbo.pbo, splits: tb.pbo.splits, sharpe: tb.baseline_sharpe_annualised,
      trials: tb.trials, shortlist: robustness.meta.pre_publication_shortlist.length, pboShortlist: tb.pbo_pre_publication_shortlist.pbo, byTrials: tb.dsr_by_trials },
    holdout: { start: hp.start_date, end: hp.end_date, strategy: { cagr: hp.strategy.cagr, mdd: hp.strategy.maximum_drawdown },
      agg: { cagr: hp.benchmark.cagr, mdd: hp.benchmark.maximum_drawdown } },
    curve: { tenors: curve.meta.tenors, tenorYears: curve.meta.tenor_years, latest: curve.monthly[curve.monthly.length - 1], timeline: curveTimeline(curve.monthly) },
    funds: fundStats,
    latest: { date: latest.signal_date, weights: latest.target_weights, eligible: latest.eligibility, momentum: latest.momentum,
      volatility: latest.realized_volatility },
    meta: { start: meta.start_date, end: meta.end_date, momentum: meta.momentum_window_days, volatility: meta.volatility_window_days,
      costBps: meta.transaction_cost_bps, rebalances: rebalanceLog.length },
    long,
    settings: { momentum: settingsMap.meta.momentum_windows, volatility: settingsMap.meta.volatility_windows,
      panels: { real: settingsPanel(settingsMap.panels.real), before: settingsPanel(settingsMap.panels.before) } },
    carry: { real: carryPeriod(carry.periods.real), before: carryPeriod(carry.periods.before) },
    live: { created: trackRecord.meta.repository_created, firstSignal: trackRecord.meta.first_live_signal, dataThrough: trackRecord.meta.data_through,
      months: trackRecord.months.map(liveMonth), total: trackRecord.since_launch, mtd: trackRecord.month_to_date ? liveMonth(trackRecord.month_to_date) : null },
  };
  // The page data is sent as saved (the files already round to cents): rounding it here once turned
  // $16,720.46 into $16,721 on a chart beside text that said $16,720. Chart-only series are trimmed.
  return { page, series: compact(series) };
}

/** Chart series rounded to 6 significant figures: lines and tooltips show no more. */
function compact<T>(value: T): T {
  if (typeof value === "number") return (Number.isFinite(value) && value !== 0 ? Number(value.toPrecision(6)) : value) as T;
  if (Array.isArray(value)) return value.map(compact) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, compact(v)])) as T;
  return value;
}
