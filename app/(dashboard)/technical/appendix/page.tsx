import { promises as fs } from "fs";
import path from "path";
import ResearchStory from "@/components/ResearchStory";
import { ResearchExperience } from "@/components/ResearchExperience";
import type { DashboardData } from "@/types/data";

// The dashboard's data is inlined in the page, so it is trimmed on the way in. Six significant
// figures is far beyond what any view shows (at most four decimals of a fraction), and the
// per-fund rolling volatilities are never drawn. The full-precision files stay in public/data.
const UNUSED = new Set(["SHY_rolling_vol", "IEF_rolling_vol", "TLT_rolling_vol"]);
function compact(key: string, value: unknown) {
  if (UNUSED.has(key)) return undefined;
  return typeof value === "number" && !Number.isInteger(value) ? Number(value.toPrecision(6)) : value;
}

async function loadData(): Promise<DashboardData> {
  const directory = path.join(process.cwd(), "public", "data");
  const read = async <T,>(name: string): Promise<T> =>
    JSON.parse(await fs.readFile(path.join(directory, name), "utf8"), compact) as T;
  const [summary, nav, rollingMetrics, weights, meta, sensitivity, regimeAnalysis, researcherView, references, yieldCurve, holdout, rateShock, signalDiagnostics, failureModes, signals, rebalances, monthlyReturns, reproducibility] = await Promise.all([
    read("summary_stats.json"), read("nav_series.json"), read("rolling_metrics.json"), read("weights.json"),
    read("meta.json"), read("sensitivity.json"), read("regime_analysis.json"),
    read("researcher_view.json"), read("references.json"),
    read("yield_curve.json"), read("holdout_analysis.json"), read("rate_shock.json"),
    read("signal_diagnostics.json"), read("failure_modes.json"),
    read("signals.json"), read("rebalance_log.json"), read("monthly_returns.json"), read("reproducibility.json"),
  ]);
  const metrics = await read<{ series: Record<string, { sharpe_tbill: number }> }>("site/metrics.json");
  const tbillSharpe = { strategy: metrics.series.strategy.sharpe_tbill, agg: metrics.series.agg.sharpe_tbill };
  return { summary, nav, rollingMetrics, weights, meta, sensitivity, regimeAnalysis, researcherView, references, yieldCurve, holdout, rateShock, signalDiagnostics, failureModes, signals, rebalances, monthlyReturns, reproducibility, tbillSharpe } as DashboardData;
}

export default async function Page() {
  const data = await loadData();
  return <ResearchExperience data={data}><ResearchStory data={data} /></ResearchExperience>;
}
