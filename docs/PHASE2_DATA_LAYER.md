# Phase 2 — data layer for the redesigned website

Status: complete (2026-12-07; extended 2026-12-08). Nothing user-visible
changed except that the existing site now shows data through 2026-12-04.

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
| `site/alternatives.json` | `analytics.alternatives` | The rule against short bonds only (SHY), a fixed mix at its average holdings, no trend filter, equal thirds, a volatility-matched AGG/T-bill mix and AGG: growth, metrics, crisis returns, and difference statistics (information ratio, P(IR>0), stationary block-bootstrap 95% interval for the CAGR gap, share of rolling 3-year windows ahead) |
| `site/timing.json` | `analytics.timing_luck` | The rule re-run on each of the last 19 trading days of the month (timing luck), plus an equal split across all days |
| `lib/engine.ts` | — | TypeScript backtest engine (rebalance-day offset, trend filter on/off, fixed mixes) + PSR/DSR functions for the lab and overfitting meter |
| `content/site.ts`, `lib/content.ts` | — | All site copy in plain and expert versions, glossary, research context, sourced outside facts, checked claims |

## How it was checked (137 tests pass)

- Fresh Yahoo data reproduced the previous published statistics exactly (checked before the refresh).
- Prices now come from the committed, hash-recorded Yahoo snapshot by default (`--live` re-downloads), because Yahoo recomputes adjusted closes on every request and they drift in about the sixth significant figure. Switching to the snapshot moved published statistics by at most about 2e-5.
- A data snapshot that ends mid-month no longer produces a month-end signal: the latest signal is 2026-11-30, not 2026-12-04. Net asset values are unchanged by this fix (the old final signal never took effect).
- The look-ahead audit passes on all 277 rebalance dates; the baseline regression gate passes.
- Site metrics reproduce the baseline summary; calendar years match the saved annual returns.
- T-bill returns never use a same-day or future rate; inflation is blank exactly where CPI is unpublished (including October 2025, never released).
- Game clues use only information available at each signal date; holding periods never overlap.
- The TypeScript engine matches the Python engine to 1e-9 on every daily NAV, rebalance and metric, for 10 configurations (including rebalance-day offsets), and on returns for the four lab alternatives; its rebalance calendar matches Python for a mid-month end and a partial first month.
- Alternatives use the same rebalance dates, one-day lag and costs as the rule; SHY-only reproduces SHY's total return minus the entry cost exactly; the volatility-matched mix has the rule's volatility.
- PSR/DSR/PBO implementations behave as the papers describe (closed forms, simulated maxima, noise ≈ 0.5 PBO).
- Site copy contains no hand-typed statistics; every placeholder resolves; all 29 data-dependent claims are true.

## Key findings to reflect honestly on the site

- Against a real T-bill rate the strategy's Sharpe is 0.19 (AGG 0.24); the 0.90 headline assumes 0%.
- Net CAGR 2.27% vs T-bills 1.80%; after inflation about −0.35% a year.
- Deflated Sharpe 0.73 and PSR 0.79 on T-bill excess returns: suggestive, not statistically conclusive.
- The value of the rule is in bad periods: 2008 +12.1%, COVID +3.6%, 2022 −4.8% (AGG −13.0%), taper −0.7% (AGG −5.1%).
- It lagged in calm rallies: 2009–2012 +5.8% vs AGG +22.4%; beat AGG in 8 of 22 full years.
- Holdout 2020–2026: CAGR 1.42% vs AGG 0.61%.
- The honest framing: the rule is a better version of "playing it safe", not a bond-market beater. Against short bonds only it ended $1,375 ahead on $10,000 (CAGR +0.38 pp a year, ahead in 74% of 3-year windows, P(IR>0) 0.91), with a slightly deeper worst fall (−7.1% vs −5.7%).
- The monthly checking matters for protection, not return: the hindsight fixed mix grew less and fell further (−9.4%); without the trend filter growth was about the same but the worst fall reached −11.5% and 2022 −8.3%.
- A volatility-matched AGG/T-bill mix grew slightly more ($17,235) but fell further (−8.9%).
- All six 95% bootstrap intervals for the CAGR difference include zero: none of the gaps is statistically conclusive.
- Timing luck is moderate and the published day is not a lucky pick: the last trading day ranks 10th of 19 (exactly the median) on final value; CAGR ranges 2.02%–2.39% across days.

## Known items for phase 3

- The game's final round (signal 2026-11-30) is still running (`complete: false`, 4 trading days); hide it or label it as in progress.
- `alternatives.json` hindsight items (fixed mix, volatility-matched AGG) must carry a visible "hindsight" label.
- `engine.json` is 180 KB gzipped; load it only when the lab is opened.
- Existing homepage still embeds about 4 MB of JSON; the new site should load per-feature data.
