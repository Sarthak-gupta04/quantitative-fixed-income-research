"""
analytics/carry.py
==================
Does a classic bond signal do better than the trend filter?  And does the
rule's timing of interest-rate risk beat simply holding the same average
duration all the time?

Variants, all on the unchanged engine (same inverse-volatility sizing,
month-end signal, next-day trade, 2 bp per unit traded):

carry            IEF/TLT are allowed only while their carry is positive;
                 SHY is always allowed.  Carry is the return a constant-
                 maturity bond earns if yields do not move: its yield over
                 the 3-month T-bill plus roll-down,
                     carry = y(M) - r_bill + D(M) * slope(M),
                 with y(M) the constant-maturity yield at the fund's maturity
                 M, D the par-bond modified duration and slope the local curve
                 slope over the last quarter-year of maturity (the same
                 definitions as the 1962 stand-ins, analytics/bond_proxies.py).
                 This is the bond carry of Koijen, Moskowitz, Pedersen &
                 Vrugt (2018) and the term-premium proxy of Fama & Bliss.
trend_and_carry  allowed only when momentum AND carry are both positive.
duration_matched SHY/IEF mix reset monthly so its duration equals the rule's
                 average duration over the same period: the same average
                 rate risk with no timing at all.  HINDSIGHT (the average is
                 only known afterwards).

Both periods: 2004-2026 on the real funds (yields known at each month-end
close from FRED H.15), and 1962-2003 on the Treasury stand-ins.  Differences
against the rule and against SHY get 95% stationary block-bootstrap intervals
(Politis & Romano 1994), the same method as analytics/alternatives.py.

Run after the baseline pipeline:  python -m analytics.carry
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from analytics.alternatives import (
    BOOTSTRAP_MEAN_BLOCK,
    BOOTSTRAP_RESAMPLES,
    BOOTSTRAP_SEED,
    constant_targets,
    difference_stats,
    monthly_rule_returns,
    nav_frame,
    stationary_bootstrap_indices,
)
from analytics.backtest import BacktestRun, run_backtest
from analytics.bond_proxies import PROXY_MATURITY_YEARS, SLOPE_STEP_YEARS, build_proxies, interpolate_yield, load_yield_panel, modified_duration
from analytics.config import DEFAULT_STRATEGY_PARAMETERS, TICKERS
from analytics.metrics import annualized_return, annualized_volatility, max_drawdown
from analytics.signals import compute_eligibility, load_processed
from analytics.site_data import SITE_DIR, START_DOLLARS, excess_sharpe, load_fred, nav_from, tbill_daily_returns

BEFORE_END = pd.Timestamp("2003-12-31")
LABELS = {
    "strategy": "The rule (trend filter)",
    "carry": "Carry filter",
    "trend_and_carry": "Trend and carry",
    "duration_matched": "Same average duration, no timing",
    "shy": "Short bonds only",
}
HINDSIGHT = {"duration_matched"}


def bill_yield() -> pd.Series:
    """3-month T-bill bond-equivalent yield (decimal), from the DTB3 discount rate."""
    d = load_fred("DTB3").dropna() / 100.0
    return 365 * d / (360 - 91 * d)


def carry_frame(dates: pd.DatetimeIndex) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Annualised carry and par-bond duration of each fund's maturity, known at each close."""
    panel = load_yield_panel()
    y = pd.DataFrame({t: interpolate_yield(panel, m) for t, m in PROXY_MATURITY_YEARS.items()})
    shorter = pd.DataFrame({t: interpolate_yield(panel, m - SLOPE_STEP_YEARS) for t, m in PROXY_MATURITY_YEARS.items()})
    slope = (y - shorter) / SLOPE_STEP_YEARS
    duration = pd.DataFrame({t: modified_duration(y[t].to_numpy(), m) for t, m in PROXY_MATURITY_YEARS.items()}, index=y.index)
    bill = bill_yield().reindex(y.index.union(bill_yield().index)).ffill().reindex(y.index)
    carry = y.sub(bill, axis=0) + duration * slope
    # Only values published on or before each date: forward-fill onto the trading calendar.
    def onto(frame: pd.DataFrame) -> pd.DataFrame:
        return frame.reindex(frame.index.union(dates)).ffill(limit=5).reindex(dates)
    return onto(carry), onto(duration)


def series_stats(daily: pd.Series, cash: pd.Series, base: pd.Timestamp, duration: pd.Series | None) -> dict:
    nav = nav_from(daily, base)
    out = {
        "final_value_of_10000": float(nav.iloc[-1] * START_DOLLARS),
        "cagr": annualized_return(nav),
        "annualized_volatility": annualized_volatility(daily),
        "max_drawdown": max_drawdown(nav),
        "sharpe_tbill": excess_sharpe(daily, cash),
        "average_duration": None if duration is None else float(duration.mean()),
    }
    if daily.index[-1] >= pd.Timestamp("2022-12-30") and daily.index[0] <= pd.Timestamp("2021-12-31"):
        out["return_2022"] = float(nav.loc["2022-12-30"] / nav.loc[:"2021-12-31"].iloc[-1] - 1)
    return out


def period_block(prices: pd.DataFrame, returns: pd.DataFrame, end: pd.Timestamp | None, label: str) -> dict:
    tc_rate = DEFAULT_STRATEGY_PARAMETERS.transaction_cost_rate
    base_run = run_backtest(prices, returns)
    carry, duration = carry_frame(prices.index)
    positive = carry > 0
    momentum_ok = compute_eligibility(base_run.momentum)
    carry_elig = positive.assign(SHY=True)
    both_elig = (positive & momentum_ok).assign(SHY=True)
    runs: dict[str, BacktestRun] = {
        "strategy": base_run,
        "carry": run_backtest(prices, returns, eligibility=carry_elig),
        "trend_and_carry": run_backtest(prices, returns, eligibility=both_elig),
    }
    for key, run in runs.items():
        if run.first_investable_date != base_run.first_investable_date:
            raise AssertionError(f"{key} starts on {run.first_investable_date.date()}, not with the rule")

    start = base_run.first_investable_date
    window = slice(start, end)
    rule_duration = (base_run.evaluation_weights[TICKERS] * duration.loc[base_run.evaluation_weights.index, TICKERS]).sum(axis=1)
    target = float(rule_duration.loc[window].mean())
    # Duration-matched: SHY/IEF weights reset at each signal so that w·D_IEF + (1−w)·D_SHY = target.
    w_ief = ((target - duration["SHY"]) / (duration["IEF"] - duration["SHY"])).clip(0, 1)
    dm_targets = constant_targets(base_run, {"SHY": 1.0, "IEF": 0.0, "TLT": 0.0})
    valid = dm_targets["SHY"].notna()
    dm_targets.loc[valid, "IEF"] = w_ief.loc[dm_targets.index[valid]]
    dm_targets.loc[valid, "SHY"] = 1 - dm_targets.loc[valid, "IEF"]

    daily = pd.DataFrame({key: run.net_daily_returns for key, run in runs.items()})
    daily["duration_matched"] = monthly_rule_returns(base_run, returns, dm_targets, tc_rate)
    daily["shy"] = monthly_rule_returns(base_run, returns, constant_targets(base_run, {"SHY": 1.0, "IEF": 0.0, "TLT": 0.0}), tc_rate)
    daily = daily.loc[window]
    if daily.isna().any().any():
        raise ValueError("Carry comparison returns contain gaps")
    base = base_run.nav_base_date
    cash = tbill_daily_returns(pd.DatetimeIndex([base, *daily.index]), load_fred("DTB3")).iloc[1:]

    weights = {key: run.evaluation_weights.loc[window] for key, run in runs.items()}
    durations = {key: (w[TICKERS] * duration.loc[w.index, TICKERS]).sum(axis=1) for key, w in weights.items()}
    durations["duration_matched"] = pd.Series(target, index=daily.index)
    durations["shy"] = duration["SHY"].loc[daily.index]

    navs = nav_frame(daily, base)
    rng = np.random.default_rng(BOOTSTRAP_SEED)
    indices = stationary_bootstrap_indices(len(daily), BOOTSTRAP_RESAMPLES, BOOTSTRAP_MEAN_BLOCK, rng)

    def versus(reference: str) -> dict:
        out = {}
        for key in LABELS:
            if key == reference:
                continue
            pair = pd.DataFrame({"strategy": navs[key], "reference": navs[reference]})
            out[key] = difference_stats(daily[key], daily[reference], pair, "reference", indices)
        return out

    month_ends = carry.loc[window].groupby(carry.loc[window].index.to_period("M")).tail(1)
    return {
        "label": label,
        "start": start.date().isoformat(),
        "end": daily.index[-1].date().isoformat(),
        "series": {key: {"label": LABELS[key], "hindsight": key in HINDSIGHT,
                         **series_stats(daily[key], cash, base, durations[key]),
                         **({"months_long_bonds_allowed": {t: float(weights[key][t].gt(0).groupby(weights[key].index.to_period("M")).first().mean())
                                                           for t in ("IEF", "TLT")}} if key in weights else {})}
                   for key in LABELS},
        "versus_rule": versus("strategy"),
        "versus_shy": versus("shy"),
        "duration_target_years": target,
        "carry_positive_share": {t: float((month_ends[t] > 0).mean()) for t in ("IEF", "TLT")},
        "carry_average": {t: float(month_ends[t].mean()) for t in ("IEF", "TLT")},
        "signal_agreement": {t: float((positive[t] == momentum_ok[t]).loc[base_run.rebalance_audit["signal_date"]].mean())
                             for t in ("IEF", "TLT")},
    }


def build_carry() -> dict:
    logging.disable(logging.INFO)
    prices, returns = load_processed()
    real = period_block(prices, returns, None, "2004 onwards, real funds")
    index, proxy_returns, _ = build_proxies()
    before = period_block(index.assign(AGG=index["IEF"]), proxy_returns.assign(AGG=proxy_returns["IEF"]), BEFORE_END,
                          "1962-2003, Treasuries rebuilt from yields")
    logging.disable(logging.NOTSET)
    return {
        "meta": {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "labels": LABELS,
            "hindsight": sorted(HINDSIGHT),
            "maturities_years": PROXY_MATURITY_YEARS,
            "carry_definition": "y(M) − 3-month T-bill (bond-equivalent, from DTB3) + D(M) × local slope; "
                                "yields are FRED H.15 constant-maturity, interpolated at each fund's maturity.",
            "bootstrap": {"method": "stationary block bootstrap (Politis & Romano 1994)", "resamples": BOOTSTRAP_RESAMPLES,
                          "mean_block_length_days": BOOTSTRAP_MEAN_BLOCK, "seed": BOOTSTRAP_SEED},
            "transaction_cost_bps": DEFAULT_STRATEGY_PARAMETERS.transaction_cost_rate * 10_000,
            "note": "Made after the rule was published, to test it against a standard bond signal; it does not change the rule.",
            "references": [
                "Koijen, Moskowitz, Pedersen & Vrugt (2018), Carry, Journal of Financial Economics 127(2), 197-225.",
                "Fama & Bliss (1987), The Information in Long-Maturity Forward Rates, American Economic Review 77(4), 680-692.",
                "Cochrane & Piazzesi (2005), Bond Risk Premia, American Economic Review 95(1), 138-160.",
            ],
        },
        "periods": {"real": real, "before": before},
    }


def main() -> None:
    out = build_carry()
    path = SITE_DIR / "carry.json"
    path.write_text(json.dumps(out, indent=1, allow_nan=False), encoding="utf-8")
    print(f"Wrote {path}")
    for name, p in out["periods"].items():
        print(f"\n{p['label']} {p['start']} → {p['end']} · duration target {p['duration_target_years']:.2f}y · carry>0 share {p['carry_positive_share']}")
        print(f"   agreement with trend at rebalances: {p['signal_agreement']}")
        for key, s in p["series"].items():
            vr = p["versus_rule"].get(key)
            vs = p["versus_shy"].get(key)
            print(f"   {s['label']:34s} ${s['final_value_of_10000']:>9,.0f} CAGR {s['cagr']:.2%} vol {s['annualized_volatility']:.2%} "
                  f"MDD {s['max_drawdown']:.1%} SR {s['sharpe_tbill']:.2f} D {s['average_duration'] or 0:.2f}"
                  + (f" 2022 {s['return_2022']:+.1%}" if 'return_2022' in s else "")
                  + (f" | vs rule {vr['cagr_difference']:+.2%} [{vr['bootstrap']['cagr_difference_ci95'][0]:+.2%}, {vr['bootstrap']['cagr_difference_ci95'][1]:+.2%}]" if vr else "")
                  + (f" | vs SHY {vs['cagr_difference']:+.2%} [{vs['bootstrap']['cagr_difference_ci95'][0]:+.2%}, {vs['bootstrap']['cagr_difference_ci95'][1]:+.2%}]" if vs else ""))


if __name__ == "__main__":
    main()
