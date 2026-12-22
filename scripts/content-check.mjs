// Renders content/site.ts against the published data; used by tests/test_site_content.py.
// Usage: node --experimental-strip-types scripts/content-check.mjs <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { buildContext, renderAll } from "../lib/content.ts";
import * as site from "../content/site.ts";

const read = name => JSON.parse(readFileSync(new URL(`../public/data/${name}`, import.meta.url), "utf8"));
const context = buildContext({
  metrics: read("site/metrics.json"), crises: read("site/crises.json"), robustness: read("site/robustness.json"),
  funds: read("site/funds.json"), summary: read("summary_stats.json"), meta: read("meta.json"),
  holdout: read("holdout_analysis.json"), researcherView: read("researcher_view.json"), sensitivity: read("sensitivity.json"),
  alternatives: read("site/alternatives.json"), timing: read("site/timing.json"),
  longHistory: read("site/long_history.json"), settingsMap: read("site/settings_map.json"),
  carry: read("site/carry.json"), trackRecord: read("site/track_record.json"),
  rebalanceCount: read("rebalance_log.json").length, startDollars: read("site/growth.json").meta.start_dollars,
});
const { claims: _claims, ...copy } = site; // eslint-disable-line @typescript-eslint/no-unused-vars
writeFileSync(process.argv[2], JSON.stringify({ rendered: renderAll(copy, context), context }));
