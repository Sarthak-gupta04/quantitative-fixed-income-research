"""Tests for the carry and duration-matched comparison (analytics/carry.py) and the warm-up option
of the backtest engine that the settings map, robustness and timing studies rely on."""

import json
import logging

import numpy as np
import pandas as pd
import pytest

from analytics.backtest import TICKERS, run_backtest
from analytics.config import PUBLIC_DATA_DIR
from analytics.signals import load_processed
from analytics.warmup import MAIN_START, load_extended

SITE = PUBLIC_DATA_DIR / "site"


def load(name):
    return json.loads((SITE / name).read_text())


@pytest.fixture(scope="module")
def carry():
    return load("carry.json")


@pytest.fixture(scope="module")
def processed():
    logging.disable(logging.WARNING)
    yield load_processed()
    logging.disable(logging.NOTSET)


def test_rule_and_short_bonds_match_the_alternatives_study(carry):
    alt = load("alternatives.json")["series"]
    real = carry["periods"]["real"]["series"]
    for key, alt_key in (("strategy", "strategy"), ("shy", "shy")):
        for stat in ("final_value_of_10000", "cagr", "max_drawdown", "annualized_volatility", "sharpe_tbill"):
            assert real[key][stat] == pytest.approx(alt[alt_key][stat], abs=1e-9), (key, stat)


def test_rebuilt_period_matches_the_long_history_study(carry):
    hist = load("long_history.json")["periods"]["before"]
    before = carry["periods"]["before"]
    assert before["start"] == hist["start"] and before["end"] == hist["end"]
    for key in ("strategy", "shy"):
        assert before["series"][key]["cagr"] == pytest.approx(hist["series"][key]["cagr"], abs=1e-9)
        assert before["series"][key]["max_drawdown"] == pytest.approx(hist["series"][key]["max_drawdown"], abs=1e-9)


def test_duration_matched_holds_the_rule_average_duration(carry):
    for period in carry["periods"].values():
        target = period["duration_target_years"]
        assert period["series"]["duration_matched"]["average_duration"] == pytest.approx(target, abs=1e-9)
        assert period["series"]["strategy"]["average_duration"] == pytest.approx(target, abs=1e-9)
        assert period["series"]["shy"]["average_duration"] < target


def test_versions_and_comparisons_are_complete(carry):
    for period in carry["periods"].values():
        assert set(period["series"]) == {"strategy", "carry", "trend_and_carry", "duration_matched", "shy"}
        assert set(period["versus_rule"]) == set(period["series"]) - {"strategy"}
        for key, v in period["versus_rule"].items():
            lo, hi = v["bootstrap"]["cagr_difference_ci95"]
            assert lo < hi, key
            diff = period["series"][key]["cagr"] - period["series"]["strategy"]["cagr"]
            assert np.sign(v["cagr_difference"]) == np.sign(diff) or abs(diff) < 1e-4
        for t in ("IEF", "TLT"):
            assert 0 < period["carry_positive_share"][t] < 1
            assert 0 < period["signal_agreement"][t] < 1
    # Only the hindsight version is labelled as such.
    assert carry["meta"]["hindsight"] == ["duration_matched"]


def test_carry_versions_were_not_adopted(carry):
    # The published rule stays the trend filter: the comparison is reported, not used to re-pick the rule.
    assert "does not change the rule" in carry["meta"]["note"]
    from analytics.config import DEFAULT_STRATEGY_PARAMETERS as P
    assert (P.momentum_window, P.volatility_window) == (60, 20)


def test_always_eligible_equals_the_no_filter_alternative(processed):
    prices, returns = processed
    always = pd.DataFrame(True, index=prices.index, columns=TICKERS)
    run = run_backtest(prices, returns, eligibility=always)
    alt = load("alternatives.json")["series"]["inverse_vol"]
    nav = float((1 + run.net_daily_returns).prod() * 10_000)
    assert nav == pytest.approx(alt["final_value_of_10000"], rel=1e-6)


def test_warm_up_start_leaves_the_published_backtest_unchanged(processed):
    prices, returns = processed
    baseline = run_backtest(prices, returns)
    logging.disable(logging.WARNING)
    ext_prices, ext_returns = load_extended()
    warmed = run_backtest(ext_prices, ext_returns, investable_from=MAIN_START)
    logging.disable(logging.NOTSET)
    assert warmed.first_investable_date == baseline.first_investable_date == MAIN_START
    common = baseline.net_daily_returns.index
    diff = (warmed.net_daily_returns.reindex(common) - baseline.net_daily_returns).abs().max()
    assert diff < 1e-12
    # Before the set-up day nothing is held, so nothing is earned or charged.
    assert (warmed.net_daily_returns.loc[: MAIN_START - pd.Timedelta(days=1)] == 0).all()


def test_warm_up_start_refuses_unready_indicators(processed):
    prices, returns = processed
    with pytest.raises(ValueError, match="warmed up|No signal date"):
        run_backtest(prices, returns, investable_from=prices.index[10])
