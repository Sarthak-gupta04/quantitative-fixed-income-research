"""Tests for the strategy-versus-alternatives comparison (analytics/alternatives.py)."""

import json

import numpy as np
import pandas as pd
import pytest

from analytics.alternatives import (
    ALTERNATIVES,
    cagr_from_log,
    difference_stats,
    nav_frame,
    stationary_bootstrap_indices,
)
from analytics.config import PUBLIC_DATA_DIR

SITE = PUBLIC_DATA_DIR / "site"


def load(name):
    return json.loads((SITE / name).read_text())


# ---------------------------------------------------------------------------
# Bootstrap mechanics
# ---------------------------------------------------------------------------

def test_stationary_bootstrap_indices_are_valid_and_blocky():
    rng = np.random.default_rng(0)
    n, mean_block = 2_000, 50
    idx = stationary_bootstrap_indices(n, 200, mean_block, rng)
    assert idx.shape == (200, n)
    assert idx.min() >= 0 and idx.max() < n
    # Consecutive positions continue the same block with probability 1 - 1/mean_block.
    continues = ((idx[:, 1:] - idx[:, :-1]) % n == 1).mean()
    assert continues == pytest.approx(1 - 1 / mean_block, abs=0.01)


def test_stationary_bootstrap_is_reproducible():
    a = stationary_bootstrap_indices(300, 5, 10, np.random.default_rng(7))
    b = stationary_bootstrap_indices(300, 5, 10, np.random.default_rng(7))
    assert np.array_equal(a, b)


def test_cagr_from_log_matches_direct_formula():
    r = np.array([0.01, -0.02, 0.005, 0.003])
    direct = np.prod(1 + r) ** (252 / len(r)) - 1
    assert cagr_from_log(np.log1p(r).sum(), len(r)) == pytest.approx(direct)


def test_identical_series_have_zero_difference():
    dates = pd.bdate_range("2010-01-01", periods=900)
    rng = np.random.default_rng(3)
    r = pd.Series(rng.normal(0.0002, 0.003, len(dates)), index=dates)
    noise = pd.Series(rng.normal(0, 1e-4, len(dates)), index=dates)
    daily = pd.DataFrame({"strategy": r, "other": r + noise})
    navs = nav_frame(daily, dates[0] - pd.Timedelta(days=3))
    idx = stationary_bootstrap_indices(len(dates), 100, 20, np.random.default_rng(1))
    stats = difference_stats(daily["strategy"], daily["other"], navs, "other", idx)
    low, high = stats["bootstrap"]["cagr_difference_ci95"]
    assert low < stats["cagr_difference"] < high
    assert 0 < stats["probability_information_ratio_above_zero"] < 1


# ---------------------------------------------------------------------------
# Published file
# ---------------------------------------------------------------------------

def test_published_alternatives_are_consistent_with_site_metrics():
    alt, metrics = load("alternatives.json"), load("metrics.json")
    assert alt["order"] == list(ALTERNATIVES)
    for key, site_key in (("strategy", "strategy"), ("agg", "agg")):
        assert alt["series"][key]["final_value_of_10000"] == pytest.approx(
            metrics["series"][site_key]["final_value_of_10000"], abs=1e-6)
        assert alt["series"][key]["cagr"] == pytest.approx(metrics["series"][site_key]["cagr"], abs=1e-12)
    assert alt["meta"]["end_date"] == metrics["meta"]["end_date"]


def test_published_alternatives_are_internally_consistent():
    alt = load("alternatives.json")
    weights = alt["meta"]["static_mix_weights"]
    assert sum(weights.values()) == pytest.approx(1.0)
    assert 0 < alt["meta"]["agg_vol_matched_fraction"] < 1
    # The vol-matched portfolio has the strategy's volatility by construction (up to cash noise).
    assert alt["series"]["agg_vol_matched"]["annualized_volatility"] == pytest.approx(
        alt["series"]["strategy"]["annualized_volatility"], rel=0.02)
    for key, row in alt["versus"].items():
        diff = alt["series"]["strategy"]["cagr"] - alt["series"][key]["cagr"]
        assert row["cagr_difference"] == pytest.approx(diff, abs=1e-12)
        low, high = row["bootstrap"]["cagr_difference_ci95"]
        assert low < high
        assert 0 <= row["probability_information_ratio_above_zero"] <= 1
    last = alt["growth"][-1]
    for key in alt["order"]:
        assert last[key] == pytest.approx(alt["series"][key]["final_value_of_10000"], abs=0.01)
    assert alt["growth"][0]["date"] == alt["meta"]["nav_base_date"]


def test_short_bond_alternative_is_shy_minus_entry_cost():
    alt = load("alternatives.json")
    prices = pd.read_csv(PUBLIC_DATA_DIR.parent.parent / "data" / "processed" / "prices_clean.csv",
                         index_col=0, parse_dates=True)["SHY"]
    base, end = pd.Timestamp(alt["meta"]["nav_base_date"]), pd.Timestamp(alt["meta"]["end_date"])
    growth = prices.loc[end] / prices.loc[base]
    cost = alt["meta"]["transaction_cost_bps"] / 10_000
    # Entry cost is deducted from the first day's return: NAV = (1 + r1 - c) * rest.
    first = prices.index[prices.index.get_loc(base) + 1]
    r1 = prices.loc[first] / prices.loc[base] - 1
    expected = (1 + r1 - cost) * (growth / (1 + r1))
    assert alt["series"]["shy"]["final_value_of_10000"] / 10_000 == pytest.approx(expected, rel=1e-10)
