# Phase 5 — Longer history, settings map, duration and costs

The original test covers 2004–2026, mostly a period of falling interest rates.
This phase asks the question an expert raises first: *what happens when rates
rise for years?* It also asks whether the chosen settings were lucky, how
sensitive the rule is to interest rates, and how much trading cost it can absorb.
The rule itself is unchanged.

## What was built

| File | Produces | Purpose |
|---|---|---|
| `analytics/bond_proxies.py` | — | Daily total returns for SHY/IEF/TLT stand-ins, rebuilt from Federal Reserve yields |
| `analytics/long_history.py` | `public/data/site/long_history.json` | The rule from 1962, eras, rate shocks, calendar years, duration, break-even costs, validation |
| `analytics/settings_map.py` | `public/data/site/settings_map.json` | 35 settings (7 look-backs × 5 volatility windows) on two periods |
| `components/site/History.tsx` | Chapter 08 "Since 1962" | The long-history story |
| `components/site/Evidence.tsx` | "Did I pick lucky settings?" | The settings heat map |
| `tests/test_long_history.py` | 13 tests | Bond maths, validation thresholds, output consistency, the warm-up audit |

Three FRED series were added to the external snapshot: DGS3, DGS7 and DGS20.
They are recorded in `data/external/manifest.json` with their hashes.

## Method (fixed before looking at the 1962–2003 results)

- **Stand-ins.** Each fund is a constant-maturity par Treasury at its current
  weighted-average maturity: 1.94 years (SHY), 8.5 (IEF) and 26.07 (TLT), from the
  iShares fund facts.
  - Each day, yesterday's bond is repriced at today's yield for its slightly
    shorter maturity. This includes roll-down: the yield is read off today's
    curve using the local slope.
  - The accrued coupon is added and a 0.15% a year fee is subtracted.
  - Yields are interpolated linearly between the published maturities and held
    flat beyond the longest one available.
- **The rule.** The same engine as the original test (`run_backtest`), with
  identical settings (60/20), a one-day lag and a 2 bp trading cost.
- **Comparisons.**
  - Short, medium and long bonds (the stand-ins).
  - A fixed mix at the rule's average weights (hindsight).
  - Cash (3-month T-bills, DTB3).
- **Eras.** Defined from the data: from 1962 to the 10-year yield's 1981 peak,
  then to its 2020 low, then to today.
- **Rate shocks.** Six windows. Each runs from the 10-year yield's low to its high
  inside a fixed search window.
- **Statistics.** The same stationary block bootstrap and PSR as `alternatives.py`.

### Validation (2004–2026, where both versions exist)

| | Monthly correlation | CAGR, real fund | CAGR, stand-in |
|---|---|---|---|
| SHY | 0.988 | 1.89% | 1.98% |
| IEF | 0.993 | 3.11% | 3.16% |
| TLT | 0.993 | 3.14% | 3.24% |
| The rule | 0.989 | 2.27% | 2.35% |

The two versions of the rule have worst falls of −7.1% (real) and −7.3%
(stand-in). They make the same in-or-out call in 97% of 276 monthly rebalances.

One change was made after a first look at this validation: roll-down was added.
Without it, the IEF stand-in earned about 0.6% a year less than the fund. That
gap is the known effect of ignoring roll-down on an upward-sloping curve, so
roll-down is the standard correction, not a tuned setting. The 1962–2003
results had not been examined at that point.

## Results

**1962–2003 (new evidence).**

| | CAGR | Worst fall | Sharpe vs T-bills | Losing years |
|---|---|---|---|---|
| The rule | 7.58% | −8.4% | 0.42 | 1 of 41 |
| Short bonds | 7.46% | −5.9% | 0.56 | 0 |
| Medium bonds | 7.49% | −18.7% | — | 7 |
| Long bonds | 7.05% | −26.1% | — | 16 |
| Cash | 6.09% | 0 | — | 0 |

- **Against short bonds:** +0.11% a year. The 95% bootstrap interval is −0.52% to
  +0.79%, and P(IR > 0) is 0.71. This cannot be told apart from zero.
- **Rising rates, 1962–1981:** the rule earned 4.73% a year. Short bonds earned
  5.70%, cash 6.35% and long bonds 0.80%. The 60-day trend filter keeps buying
  longer bonds on brief rallies, then loses when rates rise again.
- **Falling rates, 1981–2020:** the rule earned 7.03% a year against 6.04% for
  short bonds. This is where its edge comes from.
- **Rate shocks:** in all six, the rule beat medium and long bonds and trailed
  short bonds.

**Settings map.**

| | 2004–2026, real funds | 1962–2003, rebuilt |
|---|---|---|
| Settings ahead of short bonds | 86% | 77% |
| Median gap vs short bonds | +0.25% | +0.10% |
| Rank of 60/20 (Sharpe) | 7 of 35 | 13 of 35 |

The best setting before 2004 (20/20) was among the worst after 2004. There is no
stable optimum. The map was made after publication and chooses nothing. The
six-trial count used for the Deflated Sharpe Ratio is unchanged.

**Duration.** The rule's average modified duration is 3.1 years over 2004–2026,
against 7.5 for the IEF stand-in. Its correlation with the next 12 months'
change in the 10-year yield is −0.07 over 2004–2026 and 0.04 over 1962–2026.
The rule reacts to rates; it does not predict them.

**Break-even cost against short bonds.**

| Period | Break-even cost | Turnover |
|---|---|---|
| 2004–2026 | 22.9 bp | 1.8× a year |
| 1962–2003 | 5.7 bp | 2.9× a year |

Before electronic trading, Treasury trading costs were probably above 5.7 bp. The
pre-2004 edge most likely did not survive costs.

## What this changes in the story

- **Holds:** the rule's drawdown control. Its falls stay small across 64 years and
  every rate shock.
- **Weakens:** any claim that the trend signal adds return. Over 64 years, holding
  short bonds alone did about as well, with smaller falls and a better Sharpe
  ratio. The site now says this directly in Chapter 08 ("the verdict"), and a
  test-checked claim backs each sentence.

## Engine change

`assert_no_lookahead` now starts its audit at the first signal date where every
momentum and volatility input exists. Before that date, a volatility window
longer than the momentum window gives a defensive warm-up allocation that is
never evaluated, and the audit used to reject it. The published 60/20 run is
unaffected: all 137 earlier tests pass unchanged. A new test checks that a
corrupted holding after the warm-up is still caught.
