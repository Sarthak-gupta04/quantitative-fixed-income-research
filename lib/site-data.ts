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
  path: ({ date: string } & Record<SeriesKey, number>)[];
}
export interface AltSeries { key: string; label: string; plain: string; hindsight: boolean; final: number; cagr: number; vol: number; mdd: number; sharpeTbill: number; r2022: number; growth: number[] }
export interface AltVersus { key: string; diff: number; ci: [number, number]; pAbove: number; ahead3y: number; ir: number }
export interface TimingVariant { offset: number; label: string; final: number; cagr: number; mdd: number; r2022: number; sharpeTbill: number }
export interface CurvePoint { date: string; yields: (number | null)[]; slope_2s10s: number | null; inverted: boolean | null; recession: boolean | null; fed_funds: number | null }

export interface SiteData {
  copy: Omit<typeof site, "claims">;
  growth: GrowthPoint[];
  stats: Record<SeriesKey, SeriesStats>;
  years: { year: number; partial: boolean; strategy: number; agg: number }[];
  episodes: Episode[];
  alternatives: { order: string[]; series: AltSeries[]; versus: AltVersus[]; dates: string[]; staticWeights: Record<Asset, number>; volMatchedFraction: number };
  timing: { variants: TimingVariant[]; blended: { final: number; cagr: number; mdd: number }; start: string };
  robustness: { psr: number; dsr6: number; pbo: number; splits: number; sharpe: number; configs: number;
    byTrials: { trials: number; dsr: number; expected_max_sharpe_annualised: number }[] };
  holdout: { start: string; end: string; strategy: { cagr: number; mdd: number }; agg: { cagr: number; mdd: number } };
  curve: { tenors: string[]; tenorYears: number[]; monthly: CurvePoint[] };
  funds: Record<Asset, { plainName: string; role: string; duration: number; r2022: number; cagr: number; mdd: number }>;
  latest: { date: string; weights: Record<Asset, number>; eligible: Record<Asset, boolean>; momentum: Record<Asset, number>; volatility: Record<Asset, number> };
  meta: { start: string; end: string; momentum: number; volatility: number; costBps: number; rebalances: number };
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function loadSiteData(): Promise<SiteData> {
  const [metrics, crises, robustness, funds, summary, meta, holdout, researcherView, sensitivity, rebalanceLog, growth, alternatives, timing, curve] =
    await Promise.all([
      read<Json>("site/metrics.json"), read<Json>("site/crises.json"), read<Json>("site/robustness.json"), read<Json>("site/funds.json"),
      read<Json>("summary_stats.json"), read<Json>("meta.json"), read<Json>("holdout_analysis.json"), read<Json>("researcher_view.json"),
      read<Json>("sensitivity.json"), read<unknown[]>("rebalance_log.json"), read<Json>("site/growth.json"), read<Json>("site/alternatives.json"),
      read<Json>("site/timing.json"), read<Json>("site/curve.json"),
    ]);

  const context = buildContext({
    metrics, crises, robustness, funds, summary, meta, holdout, researcherView, sensitivity, alternatives, timing,
    rebalanceCount: rebalanceLog.length, startDollars: growth.meta.start_dollars,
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
  const hp = holdout.periods.holdout;

  return {
    copy,
    growth: growth.monthly,
    stats,
    years: metrics.calendar_years.map((y: Json) => ({ year: y.year, partial: y.partial, strategy: y.strategy, agg: y.agg })),
    episodes: crises.episodes,
    alternatives: { order, series: altSeries, versus, dates: alternatives.growth.map((row: Json) => row.date),
      staticWeights: alternatives.meta.static_mix_weights, volMatchedFraction: alternatives.meta.agg_vol_matched_fraction },
    timing: {
      variants: timing.variants.map((v: Json) => ({ offset: v.offset, label: v.label, final: v.final_value_of_10000, cagr: v.cagr,
        mdd: v.max_drawdown, r2022: v.return_2022, sharpeTbill: v.sharpe_tbill })),
      blended: { final: timing.blended.final_value_of_10000, cagr: timing.blended.cagr, mdd: timing.blended.max_drawdown },
      start: timing.meta.common_start,
    },
    robustness: { psr: tb.psr_vs_zero, dsr6: tb.dsr_six_trials, pbo: tb.pbo.pbo, splits: tb.pbo.splits, sharpe: tb.baseline_sharpe_annualised,
      configs: robustness.meta.configurations.length, byTrials: tb.dsr_by_trials },
    holdout: { start: hp.start_date, end: hp.end_date, strategy: { cagr: hp.strategy.cagr, mdd: hp.strategy.maximum_drawdown },
      agg: { cagr: hp.benchmark.cagr, mdd: hp.benchmark.maximum_drawdown } },
    curve: { tenors: curve.meta.tenors, tenorYears: curve.meta.tenor_years, monthly: curve.monthly },
    funds: fundStats,
    latest: { date: latest.signal_date, weights: latest.target_weights, eligible: latest.eligibility, momentum: latest.momentum,
      volatility: latest.realized_volatility },
    meta: { start: meta.start_date, end: meta.end_date, momentum: meta.momentum_window_days, volatility: meta.volatility_window_days,
      costBps: meta.transaction_cost_bps, rebalances: rebalanceLog.length },
  };
}
