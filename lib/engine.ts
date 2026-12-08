// In-browser port of the Python backtest (analytics/signals.py + analytics/backtest.py).
// It must reproduce the Python engine; tests/test_engine_parity.py checks every
// pre-specified configuration. Keep this file dependency-free (plain TypeScript)
// so Node can run it directly for the parity test.

export const ASSETS = ["SHY", "IEF", "TLT"] as const;
export type EngineAsset = (typeof ASSETS)[number];
const DEFENSIVE = 0; // SHY index in ASSETS
const MIN_REALIZED_VOLATILITY = 1e-6;

export interface EngineData {
  dates: string[];
  prices: Record<"SHY" | "IEF" | "TLT" | "AGG", number[]>;
  cash: (number | null)[];
  meta: { annualization_factor: number };
}

export interface EngineParams {
  momentumWindow: number;
  volatilityWindow: number;
  transactionCostBps: number;
  /** 0 = last trading day of the month (published rule); k = (k+1)-th last trading day. */
  rebalanceOffset?: number;
  /** false = never step aside from falling funds (inverse-volatility only). Default true. */
  trendFilter?: boolean;
  /** Hold this fixed SHY/IEF/TLT mix instead of the rule (rebalanced monthly, same costs). */
  fixedWeights?: [number, number, number];
}

export interface Rebalance {
  signalDate: string;
  effectiveDate: string;
  weights: [number, number, number];
  eligible: [boolean, boolean, boolean];
  momentum: [number, number, number];
  volatility: [number, number, number];
  tradingNotional: number;
}

export interface EngineMetrics {
  cumulativeReturn: number;
  cagr: number;
  annualizedVolatility: number;
  sharpe: number; // 0% risk-free rate, the baseline convention
  sharpeTbill: number; // daily excess over 3-month T-bills
  maxDrawdown: number;
  calmar: number;
  oneWayTurnoverPerYear: number;
  costDragPerYear: number;
  rebalances: number;
}

export interface EngineResult {
  params: EngineParams;
  firstInvestableDate: string;
  navBaseDate: string;
  dates: string[]; // NAV dates: base date followed by every return date
  nav: number[];
  benchmarkNav: number[];
  netReturns: number[]; // aligned with dates.slice(1)
  benchmarkReturns: number[];
  cashReturns: number[];
  rebalances: Rebalance[];
  metrics: EngineMetrics;
  benchmarkMetrics: EngineMetrics;
}

// Mirrors backtest._is_fully_invested: finite, long-only, and np.isclose(sum, 1, atol=1e-8) (default rtol 1e-5).
const isFullyInvested = (w: number[]) =>
  w.every(v => Number.isFinite(v) && v >= -1e-10) && Math.abs(w[0] + w[1] + w[2] - 1) <= 1e-8 + 1e-5;

function sampleStd(values: number[]): number {
  const n = values.length;
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / n;
  let squares = 0;
  for (const v of values) squares += (v - mean) * (v - mean);
  return Math.sqrt(squares / (n - 1));
}

export function validateParams(p: EngineParams): void {
  const offset = p.rebalanceOffset ?? 0;
  const fixed = p.fixedWeights;
  const fixedOk = fixed === undefined || (fixed.length === 3 && fixed.every(v => Number.isFinite(v) && v >= 0)
    && Math.abs(fixed[0] + fixed[1] + fixed[2] - 1) <= 1e-9);
  const ok = Number.isInteger(p.momentumWindow) && p.momentumWindow >= 2 && Number.isInteger(p.volatilityWindow)
    && p.volatilityWindow >= 2 && Number.isFinite(p.transactionCostBps) && p.transactionCostBps >= 0
    && Number.isInteger(offset) && offset >= 0 && fixedOk;
  if (!ok) throw new Error("Invalid engine parameters");
}

/** Last weekday (Mon–Fri) of the month containing an ISO date, as an ISO date. */
export function lastWeekdayOfMonth(isoDate: string): string {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const day = new Date(Date.UTC(year, month, 0)); // day 0 of next month = last day of this month
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

/**
 * Mirrors analytics.signals.get_rebalance_dates: one index per complete month, the
 * (offset+1)-th last trading day. A final month the data has not finished is skipped;
 * a partial first month is skipped only when it is too short for the offset.
 */
export function rebalanceIndices(dates: string[], offset = 0): number[] {
  const groups: number[][] = [];
  for (let t = 0; t < dates.length; t++) {
    if (t === 0 || dates[t].slice(0, 7) !== dates[t - 1].slice(0, 7)) groups.push([]);
    groups[groups.length - 1].push(t);
  }
  const lastDate = dates[dates.length - 1];
  const finalComplete = lastDate >= lastWeekdayOfMonth(lastDate);
  const out: number[] = [];
  groups.forEach((days, g) => {
    if (g === groups.length - 1 && !finalComplete) return;
    if (offset >= days.length) {
      if (g === 0) return;
      throw new Error(`Rebalance offset ${offset} needs ${offset + 1} trading days; ${dates[days[0]].slice(0, 7)} has ${days.length}`);
    }
    out.push(days[days.length - 1 - offset]);
  });
  return out;
}

export function runBacktest(data: EngineData, params: EngineParams): EngineResult {
  validateParams(params);
  const ann = data.meta.annualization_factor;
  const { dates } = data;
  const n = dates.length;
  const P = ASSETS.map(a => data.prices[a]);
  const agg = data.prices.AGG;
  const L = params.momentumWindow;
  const W = params.volatilityWindow;

  // Simple returns on the returns index (dates[1..]); r[a][t] is the return on dates[t].
  const r = P.map(p => p.map((v, t) => (t === 0 ? NaN : v / p[t - 1] - 1)));
  const aggR = agg.map((v, t) => (t === 0 ? NaN : v / agg[t - 1] - 1));

  // Signals on each price date.
  const momentum = P.map(p => p.map((v, t) => (t >= L ? v / p[t - L] - 1 : NaN)));
  const vol = r.map(series => series.map((_, t) => (t >= W ? sampleStd(series.slice(t - W + 1, t + 1)) * Math.sqrt(ann) : NaN)));

  const filter = params.trendFilter ?? true;
  const ruleTarget = (t: number): number[] => {
    const eligible = ASSETS.map((_, i) => (i === DEFENSIVE || !filter ? !Number.isNaN(momentum[i][t]) : momentum[i][t] > 0));
    const weights = [0, 0, 0];
    if (!eligible.some(Boolean)) return weights;
    const valid = ASSETS.map((_, i) => i).filter(i => eligible[i] && !Number.isNaN(vol[i][t]) && vol[i][t] > MIN_REALIZED_VOLATILITY);
    if (valid.length === 0) { weights[DEFENSIVE] = 1; return weights; }
    let total = 0;
    for (const i of valid) total += 1 / vol[i][t];
    for (const i of valid) weights[i] = 1 / vol[i][t] / total;
    return weights;
  };
  // A fixed mix is scheduled on exactly the dates where the rule itself has a valid target.
  const fixed = params.fixedWeights;
  const targetAt = (t: number): number[] => {
    const rule = ruleTarget(t);
    return fixed && isFullyInvested(rule) ? [...fixed] : rule;
  };

  const rebalanceIdx = rebalanceIndices(dates, params.rebalanceOffset ?? 0);

  // Active weights on the returns index, held until the next rebalance, then lagged one trading day.
  const scheduled: (number[] | null)[] = new Array(n).fill(null);
  const targets = new Map<number, number[]>();
  for (const t of rebalanceIdx) {
    const target = targetAt(t);
    targets.set(t, target);
    if (t >= 1 && isFullyInvested(target)) scheduled[t] = target;
  }
  const held: number[][] = new Array(n);
  let last = [0, 0, 0];
  for (let t = 1; t < n; t++) { if (scheduled[t]) last = scheduled[t]!; held[t] = last; }
  const active: number[][] = new Array(n);
  active[1] = [0, 0, 0];
  for (let t = 2; t < n; t++) active[t] = held[t - 1];

  // Trading notional includes the initial entry trade.
  const notional = new Array(n).fill(0);
  for (let t = 1; t < n; t++) {
    const prev = t === 1 ? [0, 0, 0] : active[t - 1];
    notional[t] = Math.abs(active[t][0] - prev[0]) + Math.abs(active[t][1] - prev[1]) + Math.abs(active[t][2] - prev[2]);
  }
  const costRate = params.transactionCostBps / 10_000;

  // First investable date: first signal with complete inputs whose next trading date exists.
  let first = -1;
  for (const t of rebalanceIdx) {
    if (t + 1 >= n) continue;
    const ready = isFullyInvested(targets.get(t)!) && ASSETS.every((_, i) => !Number.isNaN(momentum[i][t]) && !Number.isNaN(vol[i][t]));
    if (ready) { first = t + 1; break; }
  }
  if (first < 2) throw new Error("No investable start for these parameters");

  const navDates = dates.slice(first - 1);
  const netReturns: number[] = [];
  const benchmarkReturns: number[] = [];
  const cashReturns: number[] = [];
  const nav = [1];
  const benchmarkNav = [1];
  for (let t = first; t < n; t++) {
    const gross = r[0][t] * active[t][0] + r[1][t] * active[t][1] + r[2][t] * active[t][2];
    const net = gross - notional[t] * costRate;
    netReturns.push(net);
    benchmarkReturns.push(aggR[t]);
    cashReturns.push(data.cash[t] ?? 0);
    nav.push(nav[nav.length - 1] * (1 + net));
    benchmarkNav.push(benchmarkNav[benchmarkNav.length - 1] * (1 + aggR[t]));
  }

  const rebalances: Rebalance[] = [];
  for (const t of rebalanceIdx) {
    const effective = t + 1;
    if (effective < first || effective >= n || !scheduled[t]) continue;
    const triple = (f: (i: number) => number) => [f(0), f(1), f(2)] as [number, number, number];
    rebalances.push({
      signalDate: dates[t], effectiveDate: dates[effective], weights: triple(i => scheduled[t]![i]),
      eligible: [!Number.isNaN(momentum[0][t]), filter ? momentum[1][t] > 0 : !Number.isNaN(momentum[1][t]), filter ? momentum[2][t] > 0 : !Number.isNaN(momentum[2][t])],
      momentum: triple(i => momentum[i][t]), volatility: triple(i => vol[i][t]), tradingNotional: notional[effective],
    });
  }

  const years = netReturns.length / ann;
  const totalNotional = notional.slice(first).reduce((a, b) => a + b, 0);
  return {
    params, firstInvestableDate: dates[first], navBaseDate: dates[first - 1], dates: navDates, nav, benchmarkNav,
    netReturns, benchmarkReturns, cashReturns, rebalances,
    metrics: {
      ...computeMetrics(nav, netReturns, cashReturns, ann),
      oneWayTurnoverPerYear: 0.5 * totalNotional / years,
      costDragPerYear: totalNotional * costRate / years,
      rebalances: rebalances.length,
    },
    benchmarkMetrics: { ...computeMetrics(benchmarkNav, benchmarkReturns, cashReturns, ann), oneWayTurnoverPerYear: 0, costDragPerYear: 0, rebalances: 0 },
  };
}

export function computeMetrics(nav: number[], returns: number[], cash: number[], ann: number) {
  const n = returns.length;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const excess = returns.map((v, i) => v - cash[i]);
  const sd = sampleStd(returns);
  const sdExcess = sampleStd(excess);
  let peak = nav[0];
  let maxDrawdown = 0;
  for (const v of nav) { peak = Math.max(peak, v); maxDrawdown = Math.min(maxDrawdown, v / peak - 1); }
  const cagr = (nav[nav.length - 1] / nav[0]) ** (ann / n) - 1;
  return {
    cumulativeReturn: nav[nav.length - 1] / nav[0] - 1,
    cagr,
    annualizedVolatility: sd * Math.sqrt(ann),
    sharpe: (mean(returns) / sd) * Math.sqrt(ann),
    sharpeTbill: (mean(excess) / sdExcess) * Math.sqrt(ann),
    maxDrawdown,
    calmar: maxDrawdown < 0 ? cagr / Math.abs(maxDrawdown) : NaN,
  };
}

// ---------------------------------------------------------------------------
// Overfitting statistics (mirror analytics/robustness.py)
// ---------------------------------------------------------------------------

const EULER_GAMMA = 0.5772156649015329;

// Normal CDF via the complementary error function (W. J. Cody rational approximations, |error| < 1e-15).
export function normalCdf(x: number): number {
  return 0.5 * erfc(-x / Math.SQRT2);
}

function erfc(x: number): number {
  // Numerical Recipes erfc with Chebyshev fit, relative error < 1.2e-7; refined below by series for small |x|.
  const z = Math.abs(x);
  if (z < 0.5) {
    // Maclaurin series for erf, converges quickly for small z.
    let term = z, sum = z;
    for (let k = 1; k < 30; k++) { term *= -z * z / k; sum += term / (2 * k + 1); }
    const erf = (2 / Math.sqrt(Math.PI)) * sum;
    return x >= 0 ? 1 - erf : 1 + erf;
  }
  // Continued fraction (Lentz) for erfc, accurate to ~1e-15 for z >= 0.5.
  let f = z, c = z, d = 0;
  for (let k = 1; k < 200; k++) {
    const a = k / 2;
    d = z + a * d; d = d === 0 ? 1e-300 : 1 / d;
    c = z + a / c; if (c === 0) c = 1e-300;
    const delta = c * d; f *= delta;
    if (Math.abs(delta - 1) < 1e-16) break;
  }
  const value = Math.exp(-z * z) / Math.sqrt(Math.PI) / f;
  return x >= 0 ? value : 2 - value;
}

// Inverse normal CDF (Acklam's algorithm with one Halley refinement step).
export function normalInv(p: number): number {
  if (p <= 0 || p >= 1) throw new Error("p must be in (0, 1)");
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const low = 0.02425;
  let x: number;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - low) {
    const q = p - 0.5, s = q * q;
    x = (((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * q / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const e = normalCdf(x) - p;
  const u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
  return x - u / (1 + x * u / 2);
}

export function returnMoments(returns: number[]) {
  const n = returns.length;
  const mean = returns.reduce((a, b) => a + b, 0) / n;
  let m2 = 0, m3 = 0, m4 = 0;
  for (const v of returns) { const c = v - mean; m2 += c * c; m3 += c * c * c; m4 += c * c * c * c; }
  m2 /= n; m3 /= n; m4 /= n;
  return { sharpe: mean / sampleStd(returns), skew: m3 / m2 ** 1.5, kurtosis: m4 / (m2 * m2), n };
}

export function probabilisticSharpe(sr: number, threshold: number, n: number, skew: number, kurtosis: number): number {
  return normalCdf(((sr - threshold) * Math.sqrt(n - 1)) / Math.sqrt(1 - skew * sr + ((kurtosis - 1) / 4) * sr * sr));
}

export function expectedMaxSharpe(trials: number, varianceOfSharpes: number): number {
  if (trials <= 1) return 0;
  return Math.sqrt(varianceOfSharpes) * ((1 - EULER_GAMMA) * normalInv(1 - 1 / trials) + EULER_GAMMA * normalInv(1 - 1 / (trials * Math.E)));
}

export function deflatedSharpe(sr: number, n: number, skew: number, kurtosis: number, trials: number, varianceOfSharpes: number): number {
  return probabilisticSharpe(sr, expectedMaxSharpe(trials, varianceOfSharpes), n, skew, kurtosis);
}
