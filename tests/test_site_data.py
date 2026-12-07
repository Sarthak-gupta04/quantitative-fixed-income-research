"""Tests for the website data layer (analytics/site_data.py and public/data/site)."""

import json
import math

import numpy as np
import pandas as pd
import pytest

from analytics.config import PUBLIC_DATA_DIR
from analytics.site_data import EXTERNAL, calendar_year_returns, real_cagr, tbill_daily_returns

SITE = PUBLIC_DATA_DIR / "site"


def load(name):
    return json.loads((SITE / name).read_text(encoding="utf-8"))


# --- formulas ---------------------------------------------------------------

def test_tbill_conversion_uses_bond_equivalent_yield_and_calendar_days():
    dates = pd.DatetimeIndex(["2024-01-05", "2024-01-08", "2024-01-09"])  # Fri, Mon, Tue
    rate = pd.Series([4.0, 4.0, 4.0], index=dates)
    out = tbill_daily_returns(dates, rate)
    bey = 365 * 0.04 / (360 - 91 * 0.04)
    assert math.isnan(out.iloc[0])
    assert out.iloc[1] == pytest.approx((1 + bey) ** (3 / 365) - 1)  # weekend accrues 3 days
    assert out.iloc[2] == pytest.approx((1 + bey) ** (1 / 365) - 1)


def test_tbill_return_never_uses_same_day_or_future_rate():
    dates = pd.DatetimeIndex(["2024-01-08", "2024-01-09", "2024-01-10"])
    base = pd.Series([4.0, 4.0, 4.0], index=dates)
    shocked = base.copy()
    shocked.iloc[1:] = 9.0  # rate jumps on the 9th
    a, b = tbill_daily_returns(dates, base), tbill_daily_returns(dates, shocked)
    assert a.iloc[1] == pytest.approx(b.iloc[1])  # return on the 9th still earns the 8th's rate
    assert b.iloc[2] > a.iloc[2]


def test_tbill_holidays_carry_last_published_rate_forward():
    dates = pd.DatetimeIndex(["2024-07-03", "2024-07-05"])
    rate = pd.Series([5.0], index=pd.DatetimeIndex(["2024-07-03"]))
    out = tbill_daily_returns(dates, rate)
    assert not math.isnan(out.iloc[1])


def test_real_cagr_removes_inflation():
    months = pd.period_range("2020-01", "2022-01", freq="M")
    nav = pd.Series(np.linspace(1.0, 1.21, len(months)), index=months.to_timestamp(how="end").normalize())
    cpi = pd.Series(np.linspace(100, 110, len(months)), index=months)
    out = real_cagr(nav, cpi)
    assert out["months"] == 24
    assert out["real_growth"] == pytest.approx(1.21 / 1.10)
    assert out["real_cagr"] == pytest.approx((1.21 / 1.10) ** 0.5 - 1)


def test_calendar_year_returns_compound_to_total():
    dates = pd.bdate_range("2019-12-31", "2022-12-30")
    rng = np.random.default_rng(0)
    navs = pd.DataFrame({k: np.cumprod(1 + rng.normal(0, 0.001, len(dates))) for k in ("strategy", "agg", "spy", "cash")}, index=dates)
    navs.iloc[0] = 1.0
    years = calendar_year_returns(navs)
    assert [y["year"] for y in years] == [2020, 2021, 2022]
    total = np.prod([1 + y["strategy"] for y in years]) - 1
    assert total == pytest.approx(navs["strategy"].iloc[-1] / navs["strategy"].iloc[0] - 1)
    assert years[-1]["partial"] is False


# --- published files ----------------------------------------------------------

def test_growth_and_metrics_match_baseline_summary():
    summary = json.loads((PUBLIC_DATA_DIR / "summary_stats.json").read_text())
    metrics, growth = load("metrics.json"), load("growth.json")
    strategy, agg = metrics["series"]["strategy"], metrics["series"]["agg"]
    assert strategy["cumulative_return"] == pytest.approx(summary["strategy_net"]["cumulative_return"], abs=1e-6)
    assert agg["cumulative_return"] == pytest.approx(summary["benchmark"]["cumulative_return"], abs=1e-6)
    assert strategy["sharpe_rf0"] == pytest.approx(summary["strategy_net"]["sharpe_ratio"], abs=1e-6)
    assert strategy["max_drawdown"] == pytest.approx(summary["strategy_net"]["max_drawdown"], abs=1e-6)
    last = growth["monthly"][-1]
    assert last["date"] == summary["metadata"]["end_date"]
    for key in ("strategy", "agg", "spy", "cash"):
        assert last[key] == pytest.approx(metrics["series"][key]["final_value_of_10000"], abs=0.01)


def test_growth_series_is_monthly_and_inflation_only_where_published():
    rows = load("growth.json")["monthly"]
    months = [r["date"][:7] for r in rows]
    assert len(months) == len(set(months)) and months == sorted(months)
    assert rows[0]["inflation"] == pytest.approx(10_000)
    cpi = pd.read_csv(EXTERNAL / "fred" / "CPIAUCSL.csv")
    published = set(cpi.loc[pd.to_numeric(cpi.iloc[:, 1], errors="coerce").notna(), cpi.columns[0]].str[:7])
    for r in rows:  # a value exactly where CPI is published, null otherwise (never filled)
        assert (r["inflation"] is not None) == (r["date"][:7] in published)


def test_calendar_years_match_saved_annual_returns():
    saved = {r["year"]: r for r in json.loads((PUBLIC_DATA_DIR / "annual_returns.json").read_text())}
    for row in load("metrics.json")["calendar_years"]:
        assert row["strategy"] == pytest.approx(saved[row["year"]]["strategy_net"], abs=1e-9)
        assert row["agg"] == pytest.approx(saved[row["year"]]["benchmark"], abs=1e-9)


def test_crisis_episodes_are_internally_consistent():
    for episode in load("crises.json")["episodes"]:
        assert episode["start_date"] < episode["end_date"]
        first, last = episode["path"][0], episode["path"][-1]
        assert first["date"] == episode["start_date"] and last["date"] == episode["end_date"]
        for key, value in episode["returns"].items():
            assert first[key] == pytest.approx(1.0)
            assert last[key] - 1 == pytest.approx(value, abs=1e-6)
            assert episode["max_drawdown"][key] <= 0
        assert sum(episode["average_allocation"].values()) == pytest.approx(1.0)


def test_2022_episode_matches_calendar_year():
    years = {r["year"]: r for r in load("metrics.json")["calendar_years"]}
    episode = next(e for e in load("crises.json")["episodes"] if e["id"] == "2022")
    for key in ("strategy", "agg", "spy"):
        assert episode["returns"][key] == pytest.approx(years[2022][key], abs=1e-6)


def test_curve_rows_have_every_tenor_slot_and_valid_flags():
    curve = load("curve.json")
    n = len(curve["meta"]["tenors"])
    for row in curve["monthly"]:
        assert len(row["yields"]) == n
        if row["slope_2s10s"] is not None:
            assert row["inverted"] == (row["slope_2s10s"] < 0)


def test_game_rounds_are_chronological_and_use_only_prior_information():
    rounds = load("game.json")["rounds"]
    assert rounds[0]["clues"]["TLT"]["mood"] is None  # no earlier history to compare with
    for previous, current in zip(rounds, rounds[1:]):
        assert previous["holding_end_date"] < current["effective_date"]
    for r in rounds:
        assert r["signal_date"] < r["effective_date"] <= r["holding_end_date"]
        assert sum(r["model_weights"].values()) == pytest.approx(1.0)
        for clue in r["clues"].values():
            assert clue["trend"] == ("up" if clue["momentum"] > 0 else "down")
    assert all(r["complete"] for r in rounds[:-1])


def test_funds_include_strategy_universe_and_benchmark():
    funds = load("funds.json")["funds"]
    assert set(funds) == {"SHY", "IEF", "TLT", "AGG"}
    assert funds["TLT"]["facts"]["effective_duration_years"] > funds["SHY"]["facts"]["effective_duration_years"]
