"""
analytics/alternatives.py
=========================
"Was the rule worth it?"  Compares the strategy with the simpler things an
investor could have done instead, using the same engine, dates, execution lag
and trading-cost model, so that differences come from the rule alone.

Alternatives
------------
shy            100% SHY (short-term Treasuries), monthly rebalanced (no-op).
static_mix     Fixed SHY/IEF/TLT mix equal to the strategy's average holding.
               HINDSIGHT: the mix is only known after the fact.
inverse_vol    The strategy without its trend filter: inverse-volatility
               weights across all three funds every month.
equal_weight   One third in each fund, rebalanced monthly.
agg_vol_matched  k·AGG + (1−k)·T-bills, rebalanced daily without costs, with k
               chosen so its volatility equals the strategy's. HINDSIGHT.
agg            AGG buy-and-hold (the original benchmark).

For each alternative the strategy-minus-alternative daily return series gets:
annualised active return, tracking error, information ratio, the probability
that the true information ratio is above zero (PSR, Bailey & López de Prado
2012), and a 95% stationary-block-bootstrap interval (Politis & Romano 1994)
for the CAGR difference, plus the share of rolling 3-year windows in which the
strategy ended ahead.

Run after the baseline pipeline:  python -m analytics.alternatives
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from analytics.backtest import (
    BacktestRun,
    build_active_weights,
    compute_nav,
    compute_transaction_costs,
    run_backtest,
)
from analytics.config import ANNUALIZATION_FACTOR, DEFAULT_STRATEGY_PARAMETERS, TICKERS
from analytics.metrics import annualized_return, annualized_volatility, max_drawdown
from analytics.robustness import moments, probabilistic_sharpe
from analytics.signals import compute_eligibility, compute_weights, get_rebalance_dates, load_processed
from analytics.site_data import (
    EXTERNAL,
    SITE_DIR,
    START_DOLLARS,
    build_universe,
    cpi_monthly,
    episode_windows,
    excess_sharpe,
    load_external_close,
    real_cagr,
)

BOOTSTRAP_RESAMPLES = 2_000
BOOTSTRAP_MEAN_BLOCK = 63          # ~ one quarter of trading days
BOOTSTRAP_SEED = 20_261_204
ROLLING_YEARS = 3

ALTERNATIVES = {
    "strategy": {"label": "The rule (after costs)", "plain": "Trend filter + steadier funds get more money, checked monthly.", "hindsight": False},
    "shy": {"label": "Short bonds only (SHY)", "plain": "Keep everything in short-term Treasuries.", "hindsight": False},
    "static_mix": {"label": "Fixed mix (rule's average)", "plain": "Always hold the rule's average mix, never react.", "hindsight": True},
    "inverse_vol": {"label": "No trend filter", "plain": "Same sizing rule, but never step aside from falling funds.", "hindsight": False},
    "equal_weight": {"label": "Equal thirds", "plain": "One third in each fund, rebalanced monthly.", "hindsight": False},
    "agg_vol_matched": {"label": "Bond market, same risk", "plain": "Part bond market (AGG), part cash, sized to the rule's ups and downs.", "hindsight": True},
    "agg": {"label": "Bond market (AGG)", "plain": "Buy the whole U.S. bond market and hold.", "hindsight": False},
}


# ---------------------------------------------------------------------------
# Building the alternative return series
# ---------------------------------------------------------------------------

def monthly_rule_returns(run: BacktestRun, returns: pd.DataFrame, targets: pd.DataFrame,
                         tc_rate: float) -> pd.Series:
    """Net daily returns of a monthly-rebalanced target with the baseline mechanics."""
    rebalance_dates = get_rebalance_dates(returns.index)
    active = build_active_weights(targets, rebalance_dates, returns.index)
    costs = compute_transaction_costs(active, tc_rate=tc_rate).loc[run.first_investable_date:]
    window_returns = returns.loc[run.first_investable_date:]
    _, net_daily, _, _ = compute_nav(window_returns, active.loc[run.first_investable_date:], costs, run.nav_base_date)
    if not np.allclose(active.loc[run.first_investable_date:].sum(axis=1), 1.0, atol=1e-8):
        raise AssertionError("An alternative is not fully invested throughout the evaluation window")
    return net_daily


def constant_targets(run: BacktestRun, weights: dict[str, float]) -> pd.DataFrame:
    """Constant targets on the dates where the strategy itself has a valid target."""
    valid = run.target_weights.sum(axis=1).sub(1.0).abs() < 1e-8
    frame = pd.DataFrame(np.nan, index=run.target_weights.index, columns=TICKERS)
    frame.loc[valid] = [weights[t] for t in TICKERS]
    return frame


def build_daily(run: BacktestRun, returns: pd.DataFrame, tc_rate: float) -> tuple[pd.DataFrame, dict]:
    universe, _ = build_universe(run, returns)
    average = run.evaluation_weights[TICKERS].mean()
    average = average / average.sum()
    no_filter_eligibility = compute_eligibility(run.momentum)
    no_filter_eligibility[:] = run.momentum[TICKERS].notna().to_numpy()
    no_filter_targets = compute_weights(no_filter_eligibility, run.realized_volatility)
    daily = pd.DataFrame({
        "strategy": universe["strategy"],
        "shy": monthly_rule_returns(run, returns, constant_targets(run, {"SHY": 1.0, "IEF": 0.0, "TLT": 0.0}), tc_rate),
        "static_mix": monthly_rule_returns(run, returns, constant_targets(run, average.to_dict()), tc_rate),
        "inverse_vol": monthly_rule_returns(run, returns, no_filter_targets, tc_rate),
        "equal_weight": monthly_rule_returns(run, returns, constant_targets(run, {t: 1 / 3 for t in TICKERS}), tc_rate),
        "agg": universe["agg"],
    })
    k = annualized_volatility(daily["strategy"]) / annualized_volatility(universe["agg"])
    daily["agg_vol_matched"] = k * universe["agg"] + (1 - k) * universe["cash"]
    daily = daily[list(ALTERNATIVES)]
    if daily.isna().any().any():
        raise ValueError("Alternative returns contain gaps")
    details = {
        "static_mix_weights": {t: float(average[t]) for t in TICKERS},
        "agg_vol_matched_fraction": float(k),
    }
    return daily.assign(cash=universe["cash"]), details


def drifting_weights_check(run: BacktestRun, returns: pd.DataFrame, tc_rate: float) -> dict:
    """The rule with weights left to drift between rebalances, instead of held at target.

    The engine holds each month's target weights constant every day (a daily
    re-mix that is not charged). A real account would let them drift with
    prices and trade back to target only at the next rebalance, paying cost on
    that larger trade. This reruns the rule that way, as a check of the
    simplification.
    """
    audit = run.rebalance_audit.set_index("effective_date")
    dates = returns.loc[run.first_investable_date:].index
    held = pd.Series(0.0, index=TICKERS)
    nav, path = 1.0, []
    for date in dates:
        if date in audit.index:
            target = audit.loc[date, [f"weight_{t}" for t in TICKERS]].to_numpy(dtype=float)
            nav *= 1 - tc_rate * float(np.abs(target - held.to_numpy()).sum())
            held = pd.Series(target, index=TICKERS)
        r = returns.loc[date, TICKERS]
        growth = float((held * (1 + r)).sum())
        nav *= growth
        held = held * (1 + r) / growth
        path.append(nav)
    navs = pd.Series([1.0, *path], index=[run.nav_base_date, *dates])
    return {"final_value_of_10000": float(navs.iloc[-1] * START_DOLLARS), "cagr": annualized_return(navs),
            "max_drawdown": max_drawdown(navs)}


def nav_frame(daily: pd.DataFrame, base: pd.Timestamp) -> pd.DataFrame:
    navs = (1 + daily).cumprod()
    base_row = pd.DataFrame([[1.0] * daily.shape[1]], index=[base], columns=daily.columns)
    return pd.concat([base_row, navs])


# ---------------------------------------------------------------------------
# Difference statistics
# ---------------------------------------------------------------------------

def cagr_from_log(log_sum: np.ndarray | float, n: int) -> np.ndarray | float:
    return np.exp(log_sum * ANNUALIZATION_FACTOR / n) - 1


def stationary_bootstrap_indices(n: int, resamples: int, mean_block: int, rng: np.random.Generator) -> np.ndarray:
    """Politis–Romano stationary bootstrap: geometric block lengths, wrap-around."""
    starts = rng.integers(0, n, size=(resamples, n))
    new_block = rng.random((resamples, n)) < 1.0 / mean_block
    new_block[:, 0] = True
    # Position within the current block: steps since the last block start.
    positions = np.arange(n)
    last_start = np.where(new_block, positions, 0)
    last_start = np.maximum.accumulate(last_start, axis=1)
    origin = np.take_along_axis(starts, last_start, axis=1)
    return (origin + positions - last_start) % n


def difference_stats(strategy: pd.Series, other: pd.Series, navs: pd.DataFrame, key: str,
                     indices: np.ndarray) -> dict:
    diff = (strategy - other).to_numpy()
    n = len(diff)
    sr = float(diff.mean() / diff.std(ddof=1))
    skew, kurt = moments(diff)
    log_s = np.log1p(strategy.to_numpy())
    log_o = np.log1p(other.to_numpy())
    observed = float(cagr_from_log(log_s.sum(), n) - cagr_from_log(log_o.sum(), n))
    boot = cagr_from_log(log_s[indices].sum(axis=1), n) - cagr_from_log(log_o[indices].sum(axis=1), n)
    month_end = navs.groupby(navs.index.to_period("M")).last()
    horizon = ROLLING_YEARS * 12
    ratio = (month_end["strategy"] / month_end[key])
    rolling = (ratio / ratio.shift(horizon)).dropna()
    return {
        "cagr_difference": observed,
        "active_return_annualised": float(diff.mean() * ANNUALIZATION_FACTOR),
        "tracking_error": float(diff.std(ddof=1) * math.sqrt(ANNUALIZATION_FACTOR)),
        "information_ratio": float(sr * math.sqrt(ANNUALIZATION_FACTOR)),
        "probability_information_ratio_above_zero": float(probabilistic_sharpe(sr, 0.0, n, skew, kurt)),
        "bootstrap": {
            "cagr_difference_ci95": [float(np.quantile(boot, 0.025)), float(np.quantile(boot, 0.975))],
            "share_of_resamples_strategy_ahead": float((boot > 0).mean()),
        },
        "rolling_3y": {
            "windows": int(len(rolling)),
            "share_strategy_ahead": float((rolling > 1).mean()),
            "worst_relative": float(rolling.min() - 1),
            "best_relative": float(rolling.max() - 1),
        },
    }


# ---------------------------------------------------------------------------
# Assembly
# ---------------------------------------------------------------------------

def build_alternatives() -> dict:
    prices, returns = load_processed()
    run = run_backtest(prices, returns)
    tc_rate = DEFAULT_STRATEGY_PARAMETERS.transaction_cost_rate
    daily, details = build_daily(run, returns, tc_rate)
    cash = daily.pop("cash")
    navs = nav_frame(daily, run.nav_base_date)
    if not np.allclose(navs["strategy"].to_numpy(), run.net_nav.to_numpy(), rtol=0, atol=1e-12):
        raise AssertionError("Strategy NAV does not reproduce the baseline engine")
    cpi = cpi_monthly()

    treasury = pd.read_csv(EXTERNAL / "treasury" / "par_yield_all.csv", index_col=0, parse_dates=True).sort_index()
    windows = episode_windows(load_external_close("SPY"), treasury["10 Yr"])

    series = {}
    for key, info in ALTERNATIVES.items():
        nav = navs[key]
        episodes = {}
        for window in windows:
            start = navs.index[navs.index.searchsorted(window["start"], side="right") - 1]
            end = navs.index[navs.index.searchsorted(window["end"], side="right") - 1]
            episodes[window["id"]] = float(nav.loc[end] / nav.loc[start] - 1)
        series[key] = {
            **info,
            "final_value_of_10000": float(nav.iloc[-1] * START_DOLLARS),
            "cagr": annualized_return(nav),
            "annualized_volatility": annualized_volatility(daily[key]),
            "max_drawdown": max_drawdown(nav),
            "sharpe_tbill": excess_sharpe(daily[key], cash),
            "real_cagr": real_cagr(nav, cpi)["real_cagr"],
            "episodes": episodes,
        }

    rng = np.random.default_rng(BOOTSTRAP_SEED)
    indices = stationary_bootstrap_indices(len(daily), BOOTSTRAP_RESAMPLES, BOOTSTRAP_MEAN_BLOCK, rng)
    versus = {key: difference_stats(daily["strategy"], daily[key], navs, key, indices)
              for key in ALTERNATIVES if key != "strategy"}

    month_end = navs.groupby(navs.index.to_period("M")).tail(1)
    if month_end.index[0] != navs.index[0]:
        month_end = pd.concat([navs.iloc[[0]], month_end])
    growth = [{"date": d.date().isoformat(), **{k: round(float(v * START_DOLLARS), 2) for k, v in row.items()}}
              for d, row in month_end.iterrows()]

    return {
        "meta": {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "nav_base_date": run.nav_base_date.date().isoformat(),
            "first_return_date": run.first_investable_date.date().isoformat(),
            "end_date": navs.index[-1].date().isoformat(),
            "trading_days": int(len(daily)),
            "transaction_cost_bps": tc_rate * 10_000,
            "bootstrap": {"method": "stationary block bootstrap (Politis & Romano 1994)", "resamples": BOOTSTRAP_RESAMPLES,
                          "mean_block_length_days": BOOTSTRAP_MEAN_BLOCK, "seed": BOOTSTRAP_SEED},
            "note": "All monthly alternatives use the strategy's rebalance dates, one-day execution lag and "
                    "2 bp per unit traded (including entry). Items marked hindsight use information from the whole sample.",
            "drifting_weights": drifting_weights_check(run, returns, tc_rate),
            **details,
        },
        "order": list(ALTERNATIVES),
        "series": series,
        "versus": versus,
        "growth": growth,
    }


def main() -> None:
    output = build_alternatives()
    SITE_DIR.mkdir(parents=True, exist_ok=True)
    (SITE_DIR / "alternatives.json").write_text(json.dumps(output, indent=1))
    for key, row in output["series"].items():
        print(f"{key:16s} ${row['final_value_of_10000']:>9,.0f}  CAGR {row['cagr']:.2%}  vol {row['annualized_volatility']:.2%}  "
              f"maxDD {row['max_drawdown']:.2%}  2022 {row['episodes']['2022']:+.1%}")
    for key, row in output["versus"].items():
        ci = row["bootstrap"]["cagr_difference_ci95"]
        print(f"vs {key:16s} dCAGR {row['cagr_difference']:+.2%}  CI [{ci[0]:+.2%}, {ci[1]:+.2%}]  "
              f"P(IR>0) {row['probability_information_ratio_above_zero']:.2f}  3y ahead {row['rolling_3y']['share_strategy_ahead']:.0%}")


if __name__ == "__main__":
    main()
