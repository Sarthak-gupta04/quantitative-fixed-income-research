// Runs lib/engine.ts for each configuration and prints JSON for tests/test_engine_parity.py.
// Usage: node --experimental-strip-types scripts/engine-parity.mjs <configs.json> <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { runBacktest, rebalanceIndices, returnMoments, deflatedSharpe, probabilisticSharpe, expectedMaxSharpe, normalCdf, normalInv } from "../lib/engine.ts";

const data = JSON.parse(readFileSync(new URL("../public/data/site/engine.json", import.meta.url), "utf8"));
const configs = JSON.parse(readFileSync(process.argv[2], "utf8"));
const results = configs.map(params => {
  const r = runBacktest(data, params);
  return { params, firstInvestableDate: r.firstInvestableDate, navBaseDate: r.navBaseDate, dates: r.dates, nav: r.nav,
    benchmarkNav: r.benchmarkNav, netReturns: r.netReturns, rebalances: r.rebalances, metrics: r.metrics, benchmarkMetrics: r.benchmarkMetrics };
});
const stats = { cdf: [-3, -1, 0, 0.5, 2.5].map(normalCdf), inv: [0.001, 0.025, 0.5, 0.9, 0.999].map(normalInv) };
const probe = returnMoments([0.01, -0.02, 0.015, 0.003, -0.007, 0.02, -0.001]);
stats.moments = probe;
stats.psr = probabilisticSharpe(0.05, 0.01, 1500, -0.3, 6);
stats.emax = expectedMaxSharpe(6, 1e-4);
stats.dsr = deflatedSharpe(0.05, 1500, -0.3, 6, 6, 1e-4);
// A calendar that ends mid-month plus a short partial first month, for the rebalance-date rule.
const calendar = { dates: [], indices: {} };
for (let d = new Date(Date.UTC(2020, 0, 22)); d <= new Date(Date.UTC(2020, 5, 10)); d.setUTCDate(d.getUTCDate() + 1)) {
  if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) calendar.dates.push(d.toISOString().slice(0, 10));
}
for (const offset of [0, 1, 7, 15]) calendar.indices[offset] = rebalanceIndices(calendar.dates, offset);
writeFileSync(process.argv[3], JSON.stringify({ results, stats, calendar }));
