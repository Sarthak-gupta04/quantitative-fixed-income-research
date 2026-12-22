"""
analytics/settings_map.py
=========================
"Was 60/20 a lucky pick?"  Runs the unchanged rule for every combination of
its two settings on a wide grid and reports the whole map, so a reader can see
whether the published choice sits on a broad plateau or on a lonely peak
(Bailey & López de Prado: a robust rule should not depend on one exact
setting).

Grid (fixed in advance, roughly one month to one year):
    trend look-back   20, 40, 60, 90, 120, 180, 250 trading days
    volatility window 10, 20, 40, 60, 120 trading days

The map is descriptive.  It was made after the rule was published and is not
used to choose settings; the published rule stays 60/20.  The "versions
tried" count used for the multiple-testing penalty elsewhere refers to the six
versions examined before publication and is not changed by this map.

Two panels, each on one common window so every cell covers the same days:
    real   2004-2026, the real funds. Look-backs warm up on the funds' 2002-2003
           prices and every cell starts investing on the published rule's first
           day (2 Jan 2004), so the 60/20 cell equals the headline figures.
    before 1962-2003, the Treasury stand-ins from analytics/bond_proxies.py,
           from the first day every cell has a full look-back (early 1963).

Each cell reports CAGR, worst fall, Sharpe ratio over T-bills, and the CAGR
difference against holding short bonds (SHY or its stand-in) over the same
window.

Run:  python -m analytics.settings_map
"""

from __future__ import annotations

import json
import logging
import math
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from analytics.backtest import evaluate_from_date, run_backtest
from analytics.config import DEFAULT_STRATEGY_PARAMETERS, StrategyParameters
from analytics.metrics import annualized_return, max_drawdown
from analytics.site_data import SITE_DIR, excess_sharpe, load_fred, nav_from, tbill_daily_returns

MOMENTUM = (20, 40, 60, 90, 120, 180, 250)
VOLATILITY = (10, 20, 40, 60, 120)
BEFORE_END = pd.Timestamp("2003-12-31")

_DATA: dict[str, tuple[pd.DataFrame, pd.DataFrame]] = {}


def _load(panel: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    if panel not in _DATA:
        logging.disable(logging.INFO)
        if panel == "real":
            from analytics.warmup import load_extended
            _DATA[panel] = load_extended()
        else:
            from analytics.bond_proxies import build_proxies
            index, returns, _ = build_proxies()
            # Cut at 2003 so the 1962-2003 panel cannot see later data.
            index, returns = index.loc[:BEFORE_END], returns.loc[:BEFORE_END]
            _DATA[panel] = (index.assign(AGG=index["IEF"]), returns.assign(AGG=returns["IEF"]))
    return _DATA[panel]


def _run(task: tuple[str, int, int]) -> tuple[str, int, int, dict]:
    panel, momentum, volatility = task
    prices, returns = _load(panel)
    from analytics.warmup import MAIN_START
    run = run_backtest(prices, returns, StrategyParameters(momentum_window=momentum, volatility_window=volatility),
                       investable_from=MAIN_START if panel == "real" else None)
    return panel, momentum, volatility, {
        "first_investable_date": run.first_investable_date,
        "net": run.net_daily_returns,
    }


def _cell(net: pd.Series, shy: pd.Series, cash: pd.Series, start: pd.Timestamp, base: pd.Timestamp) -> dict:
    window = net.loc[start:]
    nav = nav_from(window, base)
    shy_nav = nav_from(shy.loc[window.index], base)
    return {
        "cagr": round(annualized_return(nav), 6),
        "max_drawdown": round(max_drawdown(nav), 6),
        "sharpe_tbill": round(excess_sharpe(window, cash.loc[window.index]), 4),
        "vs_short_bonds": round(annualized_return(nav) - annualized_return(shy_nav), 6),
    }


def run_grid(panels: tuple[str, ...] = ("real", "before"), workers: int = 4) -> list[tuple[str, int, int, dict]]:
    """Every look-back × volatility cell of the given panels: (panel, momentum, volatility, outputs)."""
    tasks = [(p, m, v) for p in panels for m in MOMENTUM for v in VOLATILITY]
    with ProcessPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(_run, tasks))


def build_settings_map(workers: int = 4) -> dict:
    results = run_grid(workers=workers)

    panels = {}
    for panel in ("real", "before"):
        _, returns = _load(panel)
        rows = [r for r in results if r[0] == panel]
        start = max(r[3]["first_investable_date"] for r in rows)
        dates = returns.index
        base = dates[dates.get_loc(start) - 1]
        with_base = pd.DatetimeIndex([base, *dates[dates >= start]])
        cash = tbill_daily_returns(with_base, load_fred("DTB3")).iloc[1:]
        cells = []
        for _, m, v, out in rows:
            cells.append({"momentum": m, "volatility": v, **_cell(out["net"], returns["SHY"], cash, start, base)})
        vs = np.array([c["vs_short_bonds"] for c in cells])
        sharpe = np.array([c["sharpe_tbill"] for c in cells])
        baseline = next(c for c in cells if c["momentum"] == DEFAULT_STRATEGY_PARAMETERS.momentum_window
                        and c["volatility"] == DEFAULT_STRATEGY_PARAMETERS.volatility_window)
        panels[panel] = {
            "start": start.date().isoformat(),
            "end": dates[-1].date().isoformat(),
            "short_bonds_cagr": round(annualized_return(nav_from(returns["SHY"].loc[start:], base)), 6),
            "cells": cells,
            "summary": {
                "cells": len(cells),
                "share_ahead_of_short_bonds": float((vs > 0).mean()),
                "median_vs_short_bonds": float(np.median(vs)),
                "range_vs_short_bonds": [float(vs.min()), float(vs.max())],
                "baseline_rank_by_sharpe": int((sharpe > baseline["sharpe_tbill"]).sum() + 1),
                "baseline_rank_by_vs_short_bonds": int((vs > baseline["vs_short_bonds"]).sum() + 1),
                "median_max_drawdown": float(np.median([c["max_drawdown"] for c in cells])),
                "worst_max_drawdown": float(min(c["max_drawdown"] for c in cells)),
            },
        }
    return {
        "meta": {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "momentum_windows": list(MOMENTUM),
            "volatility_windows": list(VOLATILITY),
            "baseline": {"momentum": DEFAULT_STRATEGY_PARAMETERS.momentum_window,
                         "volatility": DEFAULT_STRATEGY_PARAMETERS.volatility_window},
            "transaction_cost_bps": DEFAULT_STRATEGY_PARAMETERS.transaction_cost_rate * 10_000,
            "note": "Descriptive map made after publication; not used to choose settings. Each panel uses one common "
                    "window. Real funds: every cell starts investing on 2 Jan 2004 after warming up on 2002-2003 prices, "
                    "so the 60/20 cell equals the headline figures. Rebuilt 1962-2003: from the first day every cell has a "
                    "full look-back.",
        },
        "panels": panels,
    }


def main() -> None:
    out = build_settings_map()
    path = SITE_DIR / "settings_map.json"
    path.write_text(json.dumps(out, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print(f"Wrote {path} ({path.stat().st_size / 1024:.0f} KB)")
    for name, p in out["panels"].items():
        print(f"\n{name} {p['start']} → {p['end']}  short bonds CAGR {p['short_bonds_cagr']:.2%}")
        grid = {(c["momentum"], c["volatility"]): c for c in p["cells"]}
        print("mom\\vol " + " ".join(f"{v:>7d}" for v in VOLATILITY))
        for m in MOMENTUM:
            print(f"{m:7d} " + " ".join(f"{grid[(m, v)]['vs_short_bonds'] * 100:+7.2f}" for v in VOLATILITY))
        print(json.dumps(p["summary"]))


if __name__ == "__main__":
    main()
