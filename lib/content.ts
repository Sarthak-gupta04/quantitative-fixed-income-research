// Resolves {{path|format}} placeholders in content/site.ts against the published data.
// Dependency-free so Node can run it in tests (scripts/content-check.mjs).

export interface ContentSources {
  metrics: { series: Record<string, Record<string, unknown>>; correlations_daily: Record<string, number>; calendar_years: { year: number; partial: boolean; strategy: number; agg: number }[] };
  crises: { episodes: { id: string }[] };
  robustness: Record<string, unknown>;
  funds: { funds: Record<string, unknown> };
  summary: Record<string, unknown>;
  meta: Record<string, unknown>;
  holdout: { periods: Record<string, unknown> };
  researcherView: { latest_signal: Record<string, unknown> };
  sensitivity: Record<string, unknown>;
  alternatives: { series: Record<string, { final_value_of_10000: number }>; versus: Record<string, unknown> };
  timing: Record<string, unknown>;
  longHistory: LongHistorySource;
  settingsMap: SettingsMapSource;
  carry: Record<string, unknown>;
  trackRecord: Record<string, unknown>;
  rebalanceCount: number;
  startDollars: number;
}

interface LongHistorySource {
  eras: { id: string }[];
  stress: { id: string }[];
  [key: string]: unknown;
}
interface SettingsMapSource {
  panels: Record<string, { cells: { momentum: number; volatility: number; vs_short_bonds: number }[]; [key: string]: unknown }>;
  [key: string]: unknown;
}

export type ContentContext = Record<string, unknown>;

/** Rank (1 = best) of the cell with the given settings in a panel, by CAGR difference versus short bonds. */
function rankIn(cells: SettingsMapSource["panels"][string]["cells"], momentum: number, volatility: number): number {
  const target = cells.find(c => c.momentum === momentum && c.volatility === volatility)!;
  return cells.filter(c => c.vs_short_bonds > target.vs_short_bonds).length + 1;
}

/** Facts about the settings map that the copy states: where each period's best setting ranks in the other period. */
function settingsFacts(map: SettingsMapSource) {
  const best = (name: string) => [...map.panels[name].cells].sort((a, b) => b.vs_short_bonds - a.vs_short_bonds)[0];
  const bReal = best("real"), bBefore = best("before");
  return {
    cells: map.panels.real.cells.length,
    best_real: { momentum: bReal.momentum, volatility: bReal.volatility, rank_before: rankIn(map.panels.before.cells, bReal.momentum, bReal.volatility) },
    best_before: { momentum: bBefore.momentum, volatility: bBefore.volatility, rank_real: rankIn(map.panels.real.cells, bBefore.momentum, bBefore.volatility) },
  };
}

export function buildContext(src: ContentSources): ContentContext {
  const full = src.metrics.calendar_years.filter(y => !y.partial);
  return {
    s: src.metrics.series,
    corr: src.metrics.correlations_daily,
    years: Object.fromEntries(src.metrics.calendar_years.map(y => [String(y.year), y])),
    crisis: Object.fromEntries(src.crises.episodes.map(e => [e.id, e])),
    rb: src.robustness,
    funds: src.funds.funds,
    summary: src.summary,
    meta: src.meta,
    holdout: src.holdout.periods,
    latest: src.researcherView.latest_signal,
    sens: src.sensitivity,
    rebalances: src.rebalanceCount,
    start_dollars: src.startDollars,
    alt: src.alternatives,
    timing: src.timing,
    hist: src.longHistory,
    hist_era: Object.fromEntries(src.longHistory.eras.map(e => [e.id, e])),
    hist_stress: Object.fromEntries(src.longHistory.stress.map(e => [e.id, e])),
    smap: src.settingsMap,
    smap_facts: settingsFacts(src.settingsMap),
    carry: src.carry,
    live: src.trackRecord,
    alt_extra_vs_shy: src.alternatives.series.strategy.final_value_of_10000 - src.alternatives.series.shy.final_value_of_10000,
    beat_agg_years: full.filter(y => y.strategy > y.agg).length,
    years_count: full.length,
  };
}

export function lookup(context: ContentContext, path: string): unknown {
  let value: unknown = context;
  for (const key of path.split(".")) {
    if (value == null) return undefined;
    if (key === "length" && Array.isArray(value)) value = value.length;
    else value = (value as Record<string, unknown>)[key];
  }
  return value;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MINUS = "−";

export function format(value: unknown, kind: string): string {
  if (kind === "date" || kind === "year") {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) throw new Error(`Not a date: ${String(value)}`);
    const [y, m, d] = value.slice(0, 10).split("-").map(Number);
    return kind === "year" ? String(y) : `${d} ${MONTHS[m - 1]} ${y}`;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`Not a finite number: ${String(value)}`);
  const sign = (x: number, text: string) => (x < 0 ? MINUS + text : text);
  const pct = (x: number, digits: number) => `${(Math.abs(x) * 100).toFixed(digits)}%`;
  switch (kind) {
    case "pct0": return sign(value, pct(value, 0));
    case "pct1": return sign(value, pct(value, 1));
    case "pct2": return sign(value, pct(value, 2));
    case "spct1": return (value > 0 ? "+" : value < 0 ? MINUS : "") + pct(value, 1);
    case "spct2": return (value > 0 ? "+" : value < 0 ? MINUS : "") + pct(value, 2);
    case "apct1": return pct(value, 1);
    case "usd0": return `$${Math.round(value).toLocaleString("en-US")}`;
    case "num1": return sign(value, Math.abs(value).toFixed(1));
    case "num2": return sign(value, Math.abs(value).toFixed(2));
    case "rate1": return `${sign(value, Math.abs(value).toFixed(1))}%`; // a yield already in percent, e.g. 15.84 -> 15.8%
    case "int": return Math.round(value).toLocaleString("en-US");
    case "pp2": return `${value > 0 ? "+" : value < 0 ? MINUS : ""}${Math.abs(value).toFixed(2)} pp`;
    default: throw new Error(`Unknown format: ${kind}`);
  }
}

export const PLACEHOLDER = /\{\{([^|}]+)\|([^}]+)\}\}/g;

export function render(template: string, context: ContentContext): string {
  return template.replace(PLACEHOLDER, (_, path: string, kind: string) => {
    const value = lookup(context, path.trim());
    if (value === undefined || value === null) throw new Error(`Missing value for ${path}`);
    return format(value, kind.trim());
  });
}

// Recursively render every string in a content object.
export function renderAll<T>(content: T, context: ContentContext): T {
  if (typeof content === "string") return render(content, context) as T;
  if (Array.isArray(content)) return content.map(item => renderAll(item, context)) as T;
  if (content && typeof content === "object") {
    return Object.fromEntries(Object.entries(content).map(([k, v]) => [k, renderAll(v, context)])) as T;
  }
  return content;
}
