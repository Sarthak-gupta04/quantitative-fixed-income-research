# Phase 2 — data layer for the redesigned website

Status: complete (2026-12-07). Nothing user-visible changed except that the
existing site now shows data through 2026-12-04.

## What was built

| Output | Built by | Contents |
|---|---|---|
| Baseline refresh | `run_pipeline.py`, `analytics.research_outputs` | All `public/data/*.json` through 2026-12-04 (end date pinned in `analytics/config.py`); iShares durations updated to Dec 2026 |
| `site/growth.json` | `analytics.site_data` | Monthly value of $10,000: strategy, AGG, SPY, T-bill cash, CPI inflation line |
| `site/metrics.json` | `analytics.site_data` | Per-series CAGR, volatility, drawdown, Sharpe at 0% and vs T-bills, real (inflation-adjusted) CAGR, correlations, calendar-year returns |
| `site/crises.json` | `analytics.site_data` | Five episodes with dates set by fixed rules on the data: 2008 crisis, 2009–2012 lag, 2013 taper tantrum, 2020 COVID crash, 2022 |
| `site/curve.json` | `analytics.site_data` | Monthly Treasury par yields, all 11 tenors 1M–30Y, 2002 onward, with recession and fed-funds flags |
| `site/funds.json` | `analytics.site_data` | iShares fund facts (duration, yield, fees, holdings) plus historical statistics per fund |
| `site/game.json` | `analytics.site_data` | One round per rebalance: plain clues (trend up/down, calm/choppy) known at the signal date, model weights, what each fund returned next |
| `site/engine.json` | `analytics.site_data` | Exact cleaned prices and T-bill returns for the in-browser engine |
| `site/robustness.json` | `analytics.robustness` | Probabilistic Sharpe, Deflated Sharpe (and how it falls with more trials), probability of backtest overfitting |
| `lib/engine.ts` | — | TypeScript backtest engine + PSR/DSR functions for the lab and overfitting meter |
| `content/site.ts`, `lib/content.ts` | — | All site copy in plain and expert versions, glossary, research context, sourced outside facts, checked claims |

## How it was checked (118 tests pass)

- Fresh Yahoo data reproduces the previous published statistics exactly (checked before the refresh).
- The look-ahead audit passes on all 277 rebalance dates; the baseline regression gate passes.
- Site metrics reproduce the baseline summary; calendar years match the saved annual returns.
- T-bill returns never use a same-day or future rate; inflation is blank exactly where CPI is unpublished (including October 2025, never released).
- Game clues use only information available at each signal date; holding periods never overlap.
- The TypeScript engine matches the Python engine to 1e-9 on every daily NAV, rebalance and metric, for 8 configurations.
- PSR/DSR/PBO implementations behave as the papers describe (closed forms, simulated maxima, noise ≈ 0.5 PBO).
- Site copy contains no hand-typed statistics; every placeholder resolves; all 20 data-dependent claims are true.

## Key findings to reflect honestly on the site

- Against a real T-bill rate the strategy's Sharpe is 0.19 (AGG 0.24); the 0.90 headline assumes 0%.
- Net CAGR 2.27% vs T-bills 1.80%; after inflation about −0.35% a year.
- Deflated Sharpe 0.73 and PSR 0.79 on T-bill excess returns: suggestive, not statistically conclusive.
- The value of the rule is in bad periods: 2008 +12.1%, COVID +3.6%, 2022 −4.8% (AGG −13.0%), taper −0.7% (AGG −5.1%).
- It lagged in calm rallies: 2009–2012 +5.8% vs AGG +22.4%; beat AGG in 8 of 22 full years.
- Holdout 2020–2026: CAGR 1.42% vs AGG 0.61%.

## Known items for phase 3

- The pipeline treats the last data date (2026-12-04) as a month-end signal; the site should label it as provisional, not a real monthly decision.
- `engine.json` is 180 KB gzipped; load it only when the lab is opened.
- Existing homepage still embeds about 4 MB of JSON; the new site should load per-feature data.
