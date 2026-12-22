"""
analytics/warmup.py
===================
Real-fund prices with a longer indicator warm-up, for studies that compare
many settings of the rule.

The main backtest data starts in October 2003 (AGG's first prices plus a
63-day warm-up), which is enough for the published 60-day look-back but not
for longer ones. SHY, IEF and TLT themselves trade from July 2002, so their
earlier prices can warm up longer look-backs. Used together with
``run_backtest(..., investable_from=MAIN_START)``, every setting then starts
investing on the same day as the published rule (2 January 2004) and is
measured over exactly the same window, so its figures line up with the
headline numbers.

Prices on and after the main data's first date are the main data itself; the
earlier rows come from the same committed Yahoo snapshot and are checked to
join it without a break.
"""

from __future__ import annotations

import pandas as pd

from analytics.config import PROJECT_ROOT, TICKERS
from analytics.signals import load_processed

SNAPSHOT = PROJECT_ROOT / "data" / "external" / "yahoo"
MAIN_START = pd.Timestamp("2004-01-02")  # the published rule's first invested day


def load_extended() -> tuple[pd.DataFrame, pd.DataFrame]:
    prices, returns = load_processed()
    first = prices.index[0]
    earlier = pd.concat(
        {t: pd.read_csv(SNAPSHOT / f"{t}.csv", parse_dates=["date"], index_col="date")["Adj Close"] for t in TICKERS},
        axis=1, sort=True,
    ).dropna()
    overlap = earlier.loc[first:prices.index[min(40, len(prices) - 1)]]
    gap = (overlap / prices.loc[overlap.index, TICKERS] - 1).abs().to_numpy().max()
    if gap > 1e-9:
        raise ValueError(f"Snapshot prices do not join the main data (max relative gap {gap:.2e}).")
    earlier = earlier.loc[: first - pd.Timedelta(days=1)]
    extended = pd.concat([earlier.assign(AGG=float("nan")), prices]).sort_index()
    ext_returns = extended.pct_change(fill_method=None).iloc[1:]
    # Returns on the main dates are the main data's own returns, untouched.
    ext_returns.loc[returns.index, returns.columns] = returns
    return extended, ext_returns
