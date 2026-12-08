"""Tests for the rebuilt Treasury history, the 1962-2003 test, duration,
break-even cost and the settings map."""

import json

import numpy as np
import pandas as pd
import pytest

from analytics.backtest import assert_no_lookahead, run_backtest
from analytics.bond_proxies import (
    PROXY_MATURITY_YEARS,
    interpolate_yield,
    modified_duration,
    par_bond_price,
    proxy_returns,
)
from analytics.config import PUBLIC_DATA_DIR, StrategyParameters
from analytics.signals import load_processed

SITE = PUBLIC_DATA_DIR / "site"


def load(name):
    return json.loads((SITE / name).read_text())


# ---------------------------------------------------------------------------
# Bond maths
# ---------------------------------------------------------------------------

def test_par_bond_prices_at_par():
    for y in (0.01, 0.05, 0.15):
        for n in (1.94, 8.5, 26.07):
            assert par_bond_price(np.array(y), np.array(y), n) == pytest.approx(1.0, abs=1e-12)


def test_modified_duration_matches_numerical_derivative():
    for y in (0.005, 0.04, 0.12):
        for n in (1.94, 8.5, 26.07):
            h = 1e-6
            numeric = -(par_bond_price(np.array(y + h), np.array(y), n) - par_bond_price(np.array(y - h), np.array(y), n)) / (2 * h)
            assert modified_duration(np.array(y), n) == pytest.approx(numeric, rel=1e-5)


def test_unchanged_flat_curve_earns_the_coupon_less_fee():
    dates = pd.bdate_range("2000-01-03", periods=260)
    yld = pd.Series(0.05, index=dates)
    r = proxy_returns(yld, 8.5, slope=pd.Series(0.0, index=dates), expense_ratio=0.0).iloc[1:]
    growth = (1 + r).prod() ** (365.25 / (dates[-1] - dates[0]).days) - 1
    # A par bond whose yield never moves returns its yield (simple accrual each day).
    assert growth == pytest.approx(0.05, abs=0.002)


def test_rate_rise_loses_about_duration_times_change():
    dates = pd.DatetimeIndex(["2000-01-03", "2000-01-04"])
    yld = pd.Series([0.05, 0.06], index=dates)
    r = proxy_returns(yld, 8.5, slope=pd.Series(0.0, index=dates), expense_ratio=0.0).iloc[1]
    assert r == pytest.approx(-modified_duration(np.array(0.05), 8.5) * 0.01, abs=0.004)


def test_interpolation_is_linear_and_flat_beyond_the_ends():
    panel = pd.DataFrame({"DGS1": [0.01], "DGS10": [0.04], "DGS20": [np.nan]}, index=[pd.Timestamp("2000-01-03")])
    panel = panel.reindex(columns=["DGS1", "DGS2", "DGS3", "DGS5", "DGS7", "DGS10", "DGS20", "DGS30"])
    assert interpolate_yield(panel, 5.5).iloc[0] == pytest.approx(0.025)
    assert interpolate_yield(panel, 26.07).iloc[0] == pytest.approx(0.04)
    assert interpolate_yield(panel, 0.5).iloc[0] == pytest.approx(0.01)


# ---------------------------------------------------------------------------
# Published long-history output
# ---------------------------------------------------------------------------

def test_standins_track_the_real_funds():
    v = load("long_history.json")["validation"]
    for ticker, fund in v["funds"].items():
        assert fund["monthly_correlation"] > 0.98, ticker
        assert abs(fund["cagr_standin"] - fund["cagr_fund"]) < 0.0025, ticker
    rule = v["rule"]
    assert rule["monthly_correlation"] > 0.98
    assert abs(rule["cagr_standin"] - rule["cagr_real"]) < 0.0025
    assert abs(rule["max_drawdown_standin"] - rule["max_drawdown_real"]) < 0.01
    assert rule["same_defensive_call_share"] > 0.9


def test_long_history_periods_are_consistent():
    data = load("long_history.json")
    meta, periods = data["meta"], data["periods"]
    assert meta["maturities_years"] == PROXY_MATURITY_YEARS
    assert periods["before"]["start"] == meta["first_return_date"]
    assert periods["before"]["end"] < meta["original_start"] <= periods["original"]["start"]
    assert periods["before"]["start"].startswith("1962")
    for p in periods.values():
        for key, s in p["series"].items():
            assert -1 < s["max_drawdown"] <= 0, key
            assert 0 <= s["losing_years"] <= s["years"]
    # Growth ends where the "all" period ends.
    g = data["growth"]
    assert g[0]["strategy"] == pytest.approx(10_000)
    assert g[-1]["strategy"] == pytest.approx(periods["all"]["series"]["strategy"]["final_value_of_10000"], abs=0.01)


def test_stress_windows_are_rate_rises():
    for s in load("long_history.json")["stress"]:
        assert s["start"] < s["end"]
        assert s["yield_to"] > s["yield_from"] + 1.0, s["id"]


def test_rate_eras_cover_the_whole_run_without_overlap():
    eras = load("long_history.json")["eras"]
    assert [e["id"] for e in eras] == ["rising", "falling", "rising_again"]
    for a, b in zip(eras, eras[1:]):
        assert a["end"] < b["start"]
    assert eras[0]["yield_to"] > 14 and eras[1]["yield_to"] < 1


def test_duration_sits_between_short_and_long_funds():
    d = load("long_history.json")["duration"]
    for block in (d["long"], d["real"]):
        assert block["fund_average"]["SHY"] - 0.5 < block["min"] <= block["average"] <= block["max"]
        assert block["max"] < block["fund_average"]["TLT"]
        assert 0 < block["share_of_days_at_short_only"] < 1


def test_break_even_costs_exceed_the_assumed_cost():
    costs = load("long_history.json")["costs"]
    for block in costs.values():
        assert block["assumed_cost_bps"] == 2.0
        for key in ("break_even_bps_vs_shy", "break_even_bps_vs_static_mix"):
            assert block[key] is None or block[key] > block["assumed_cost_bps"]


# ---------------------------------------------------------------------------
# Settings map
# ---------------------------------------------------------------------------

def test_settings_map_is_complete_and_includes_the_baseline():
    data = load("settings_map.json")
    meta = data["meta"]
    for name, panel in data["panels"].items():
        cells = panel["cells"]
        assert len(cells) == len(meta["momentum_windows"]) * len(meta["volatility_windows"]), name
        assert {(c["momentum"], c["volatility"]) for c in cells} == {
            (m, v) for m in meta["momentum_windows"] for v in meta["volatility_windows"]}
        s = panel["summary"]
        vs = [c["vs_short_bonds"] for c in cells]
        assert s["share_ahead_of_short_bonds"] == pytest.approx(np.mean(np.array(vs) > 0))
        assert 1 <= s["baseline_rank_by_sharpe"] <= len(cells)
    assert data["panels"]["before"]["end"] <= "2003-12-31"


def test_lookahead_audit_skips_only_warm_up():
    """A volatility window longer than the momentum window has a defensive warm-up;
    the run still passes the look-ahead audit from the first complete signal."""
    prices, returns = load_processed()
    run = run_backtest(prices, returns, StrategyParameters(momentum_window=20, volatility_window=120))
    assert run.realized_volatility.loc[run.first_investable_date:].iloc[0].notna().all()
    # Corrupting a post-warm-up holding must still be caught.
    active = run.active_weights.copy()
    later = active.index[active.index.get_loc(run.first_investable_date) + 30]
    active.loc[later, ["SHY", "IEF", "TLT"]] = [0.2, 0.3, 0.5]
    from analytics.signals import get_rebalance_dates
    with pytest.raises(AssertionError):
        assert_no_lookahead(run.target_weights, active, run.momentum, run.realized_volatility,
                            get_rebalance_dates(prices.index), returns.index)
