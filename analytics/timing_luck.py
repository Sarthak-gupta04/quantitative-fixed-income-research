"""
analytics/timing_luck.py
========================
Rebalance-day "timing luck" (Hoffstein, Faber & Braun 2020): how much do the
results depend on trading on the LAST trading day of each month, rather than
on any other day?

The same rule is run with every possible rebalance day, offset k = 0 (last
trading day, the published rule) through the largest k that every complete
month in the sample supports.  Every variant starts on the published rule's
first day (2 Jan 2004), set up from its own latest signal (indicators warm up
on the funds' 2002-2003 prices), so all variants share the headline window.  A "blended" series splits
money equally across all rebalance days (daily re-mixed), the standard way to
remove timing luck.

Run after the baseline pipeline:  python -m analytics.timing_luck
"""

from __future__ import annotations

import json
import math
from dataclasses import replace
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from analytics.backtest import evaluate_from_date, run_backtest
from analytics.config import ANNUALIZATION_FACTOR, DEFAULT_STRATEGY_PARAMETERS
from analytics.metrics import annualized_return, annualized_volatility, max_drawdown
from analytics.signals import is_complete_final_month, load_processed
from analytics.site_data import SITE_DIR, START_DOLLARS, excess_sharpe, load_fred, tbill_daily_returns

ORDINALS = {1: "2nd", 2: "3rd"}


def offset_label(offset: int) -> str:
    if offset == 0:
        return "Last trading day"
    return f"{ORDINALS.get(offset, f'{offset + 1}th')}-last trading day"


def max_supported_offset(index: pd.DatetimeIndex) -> int:
    """Largest offset every complete month (after the first) can supply."""
    counts = pd.Series(1, index=index).groupby(index.to_period("M")).sum()
    counts = counts.iloc[1:]  # the first month may start part-way through
    if not is_complete_final_month(index):
        counts = counts.iloc[:-1]
    return int(counts.min()) - 1


def window_return(nav: pd.Series, start: str, end: str) -> float:
    start_ts = nav.index[nav.index.searchsorted(pd.Timestamp(start), side="right") - 1]
    end_ts = nav.index[nav.index.searchsorted(pd.Timestamp(end), side="right") - 1]
    return float(nav.loc[end_ts] / nav.loc[start_ts] - 1)


def series_stats(daily: pd.Series, nav: pd.Series, cash: pd.Series) -> dict:
    return {
        "final_value_of_10000": float(nav.iloc[-1] * START_DOLLARS),
        "cagr": annualized_return(nav),
        "annualized_volatility": annualized_volatility(daily),
        "max_drawdown": max_drawdown(nav),
        "sharpe_tbill": excess_sharpe(daily, cash),
        "sharpe_rf0": float(daily.mean() / daily.std(ddof=1) * math.sqrt(ANNUALIZATION_FACTOR)),
        "return_2022": window_return(nav, "2021-12-31", "2022-12-30"),
        "return_gfc": window_return(nav, "2007-10-09", "2009-03-09"),
    }


def build_timing() -> dict:
    from analytics.warmup import MAIN_START, load_extended
    main_prices, _ = load_processed()
    prices, returns = load_extended()
    offsets = list(range(max_supported_offset(main_prices.index) + 1))
    runs = {k: run_backtest(prices, returns, replace(DEFAULT_STRATEGY_PARAMETERS, rebalance_offset=k), investable_from=MAIN_START)
            for k in offsets}
    common_start = max(run.first_investable_date for run in runs.values())
    windows = {k: evaluate_from_date(run, common_start) for k, run in runs.items()}
    base_date = windows[0].nav_base_date
    daily = pd.DataFrame({k: w.net_daily_returns for k, w in windows.items()})
    if daily.isna().any().any():
        raise ValueError("Offsets do not share a common return index")
    with_base = pd.DatetimeIndex([base_date, *daily.index])
    cash = tbill_daily_returns(with_base, load_fred("DTB3")).iloc[1:]

    def nav(series: pd.Series) -> pd.Series:
        values = np.concatenate(([1.0], (1 + series).cumprod().to_numpy()))
        return pd.Series(values, index=with_base)

    variants = []
    navs = {}
    for k in offsets:
        navs[k] = nav(daily[k])
        if not np.allclose(navs[k].to_numpy(), windows[k].net_nav.to_numpy(), rtol=0, atol=1e-12):
            raise AssertionError(f"Offset {k} NAV mismatch")
        variants.append({"offset": k, "label": offset_label(k), **series_stats(daily[k], navs[k], cash)})
    blended_daily = daily.mean(axis=1)
    blended = {"label": "Split equally across all rebalance days",
               **series_stats(blended_daily, nav(blended_daily), cash)}

    def spread(key: str) -> dict:
        values = np.array([v[key] for v in variants])
        baseline = variants[0][key]
        return {
            "min": float(values.min()), "max": float(values.max()), "median": float(np.median(values)),
            "baseline": float(baseline),
            "baseline_rank_from_best": int((values > baseline).sum() + 1),
            "count": int(len(values)),
        }

    nav_table = pd.DataFrame(navs)
    month_end = nav_table.groupby(with_base.to_period("M")).tail(1)
    if month_end.index[0] != nav_table.index[0]:
        month_end = pd.concat([nav_table.iloc[[0]], month_end])
    paths = [{"date": d.date().isoformat(), "values": [round(float(v * START_DOLLARS), 2) for v in row]}
             for d, row in month_end.iterrows()]

    return {
        "meta": {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "common_start": common_start.date().isoformat(),
            "nav_base_date": base_date.date().isoformat(),
            "end_date": daily.index[-1].date().isoformat(),
            "offsets": offsets,
            "note": "Offset k rebalances on the (k+1)-th last trading day of each month; k = 0 is the published rule. "
                    "Everything else (signals, one-day lag, 2 bp costs) is unchanged. All variants share one window.",
            "reference": "Hoffstein, Faber & Braun (2020), Rebalance Timing Luck: The (Dumb) Luck of Smart Beta.",
        },
        "variants": variants,
        "blended": blended,
        "spread": {key: spread(key) for key in ("cagr", "max_drawdown", "sharpe_tbill", "return_2022", "final_value_of_10000")},
        "paths": paths,
    }


def main() -> None:
    output = build_timing()
    SITE_DIR.mkdir(parents=True, exist_ok=True)
    (SITE_DIR / "timing.json").write_text(json.dumps(output, indent=1))
    for v in output["variants"]:
        print(f"{v['offset']:2d} {v['label']:28s} ${v['final_value_of_10000']:>8,.0f} CAGR {v['cagr']:.2%} "
              f"maxDD {v['max_drawdown']:.2%} SR(T-bill) {v['sharpe_tbill']:.2f} 2022 {v['return_2022']:+.1%}")
    b = output["blended"]
    print(f"blended ${b['final_value_of_10000']:,.0f} CAGR {b['cagr']:.2%} maxDD {b['max_drawdown']:.2%} SR {b['sharpe_tbill']:.2f}")
    print(json.dumps(output["spread"], indent=1))


if __name__ == "__main__":
    main()
