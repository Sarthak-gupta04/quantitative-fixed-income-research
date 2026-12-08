"""The in-browser TypeScript engine (lib/engine.ts) must reproduce the Python engine.

Prices come from public/data/site/engine.json, which build_engine_data writes
from the exact cleaned prices, so this test needs no processed or raw data.
Requires Node.js >= 22.6 (TypeScript type stripping); skipped otherwise.
"""

import json
import math
import shutil
import subprocess
from statistics import NormalDist

import numpy as np
import pandas as pd
import pytest

from analytics.alternatives import constant_targets, monthly_rule_returns
from analytics.backtest import run_backtest
from analytics.config import PROJECT_ROOT, PUBLIC_DATA_DIR, SENSITIVITY_PARAMETER_GRID, TICKERS, StrategyParameters
from analytics.signals import compute_eligibility, compute_weights, get_rebalance_dates
from analytics.metrics import annualized_return, annualized_volatility, max_drawdown, sharpe_ratio
from analytics.robustness import deflated_sharpe, expected_max_sharpe, moments, probabilistic_sharpe

TOL = 1e-9
EXTRA = [StrategyParameters(momentum_window=120, volatility_window=60),
         StrategyParameters(momentum_window=20, volatility_window=10, transaction_cost_rate=10 / 10_000),
         StrategyParameters(rebalance_offset=3),
         StrategyParameters(momentum_window=40, rebalance_offset=18)]
CONFIGS = [*SENSITIVITY_PARAMETER_GRID, *EXTRA]
# Lab-only modes compared with analytics.alternatives (same mechanics, baseline windows).
ALT_MODES = ["shy", "equal_weight", "static_mix", "inverse_vol"]


def node_supports_types() -> bool:
    if shutil.which("node") is None:
        return False
    out = subprocess.run(["node", "--version"], capture_output=True, text=True).stdout.strip().lstrip("v")
    major, minor = (int(x) for x in out.split(".")[:2])
    return (major, minor) >= (22, 6)


pytestmark = pytest.mark.skipif(not node_supports_types(), reason="Node.js >= 22.6 required")


@pytest.fixture(scope="module")
def engine_data():
    return json.loads((PUBLIC_DATA_DIR / "site" / "engine.json").read_text())


@pytest.fixture(scope="module")
def prices_returns(engine_data):
    prices = pd.DataFrame(engine_data["prices"], index=pd.to_datetime(engine_data["dates"]))
    prices.index.name = "Date"
    return prices, prices.pct_change(fill_method=None).iloc[1:]


def alt_static_weights(prices_returns):
    run = run_backtest(*prices_returns)
    average = run.evaluation_weights[TICKERS].mean()
    return (average / average.sum()).tolist()


def alt_config(mode, static_weights):
    base = {"momentumWindow": 60, "volatilityWindow": 20, "transactionCostBps": 2.0}
    if mode == "shy":
        return {**base, "fixedWeights": [1, 0, 0]}
    if mode == "equal_weight":
        return {**base, "fixedWeights": [1 / 3, 1 / 3, 1 - 2 / 3]}
    if mode == "static_mix":
        return {**base, "fixedWeights": static_weights}
    return {**base, "trendFilter": False}


@pytest.fixture(scope="module")
def node_output(tmp_path_factory, prices_returns):
    folder = tmp_path_factory.mktemp("parity")
    configs = [{"momentumWindow": p.momentum_window, "volatilityWindow": p.volatility_window,
                "transactionCostBps": p.transaction_cost_rate * 10_000, "rebalanceOffset": p.rebalance_offset}
               for p in CONFIGS]
    static_weights = alt_static_weights(prices_returns)
    configs += [alt_config(mode, static_weights) for mode in ALT_MODES]
    (folder / "configs.json").write_text(json.dumps(configs))
    subprocess.run(["node", "--experimental-strip-types", "--no-warnings", str(PROJECT_ROOT / "scripts" / "engine-parity.mjs"),
                    str(folder / "configs.json"), str(folder / "out.json")], check=True)
    return json.loads((folder / "out.json").read_text())


def test_engine_prices_reproduce_published_baseline(prices_returns):
    run = run_backtest(*prices_returns)
    summary = json.loads((PUBLIC_DATA_DIR / "summary_stats.json").read_text())["strategy_net"]
    assert annualized_return(run.net_nav) == pytest.approx(summary["annualized_return"], abs=5e-7)
    assert sharpe_ratio(run.net_daily_returns) == pytest.approx(summary["sharpe_ratio"], abs=5e-7)


@pytest.mark.parametrize("index", range(len(CONFIGS)))
def test_typescript_engine_matches_python(index, prices_returns, node_output):
    params = CONFIGS[index]
    py = run_backtest(*prices_returns, params)
    ts = node_output["results"][index]

    assert ts["firstInvestableDate"] == py.first_investable_date.date().isoformat()
    assert ts["navBaseDate"] == py.nav_base_date.date().isoformat()
    assert ts["dates"] == [d.date().isoformat() for d in py.net_nav.index]
    np.testing.assert_allclose(ts["nav"], py.net_nav.to_numpy(), rtol=0, atol=TOL)
    np.testing.assert_allclose(ts["benchmarkNav"], py.benchmark_nav.to_numpy(), rtol=0, atol=TOL)
    np.testing.assert_allclose(ts["netReturns"], py.net_daily_returns.to_numpy(), rtol=0, atol=TOL)

    audit = py.rebalance_audit.reset_index(drop=True)
    assert len(ts["rebalances"]) == len(audit)
    for event, (_, row) in zip(ts["rebalances"], audit.iterrows()):
        assert event["signalDate"] == pd.Timestamp(row["signal_date"]).date().isoformat()
        assert event["effectiveDate"] == pd.Timestamp(row["effective_date"]).date().isoformat()
        np.testing.assert_allclose(event["weights"], [row["weight_SHY"], row["weight_IEF"], row["weight_TLT"]], rtol=0, atol=TOL)
        assert event["tradingNotional"] == pytest.approx(row["trading_notional"], abs=TOL)

    m = ts["metrics"]
    assert m["cagr"] == pytest.approx(annualized_return(py.net_nav), abs=TOL)
    assert m["annualizedVolatility"] == pytest.approx(annualized_volatility(py.net_daily_returns), abs=TOL)
    assert m["sharpe"] == pytest.approx(sharpe_ratio(py.net_daily_returns), abs=1e-8)
    assert m["maxDrawdown"] == pytest.approx(max_drawdown(py.net_nav), abs=TOL)
    assert m["rebalances"] == len(audit)
    assert ts["benchmarkMetrics"]["cagr"] == pytest.approx(annualized_return(py.benchmark_nav), abs=TOL)


@pytest.mark.parametrize("mode", ALT_MODES)
def test_typescript_alternative_modes_match_python(mode, prices_returns, node_output):
    prices, returns = prices_returns
    run = run_backtest(prices, returns)
    if mode == "inverse_vol":
        eligibility = compute_eligibility(run.momentum)
        eligibility[:] = run.momentum[TICKERS].notna().to_numpy()
        targets = compute_weights(eligibility, run.realized_volatility)
    else:
        weights = dict(zip(TICKERS, alt_config(mode, alt_static_weights(prices_returns))["fixedWeights"]))
        targets = constant_targets(run, weights)
    expected = monthly_rule_returns(run, returns, targets, 2.0 / 10_000)
    ts = node_output["results"][len(CONFIGS) + ALT_MODES.index(mode)]
    assert ts["firstInvestableDate"] == run.first_investable_date.date().isoformat()
    np.testing.assert_allclose(ts["netReturns"], expected.to_numpy(), rtol=0, atol=TOL)
    np.testing.assert_allclose(ts["nav"][1:], (1 + expected).cumprod().to_numpy(), rtol=0, atol=TOL)


def test_typescript_rebalance_calendar_matches_python(node_output):
    dates = pd.DatetimeIndex(node_output["calendar"]["dates"])
    for offset, indices in node_output["calendar"]["indices"].items():
        expected = get_rebalance_dates(dates, offset=int(offset))
        assert [dates[i] for i in indices] == list(expected)


def test_baseline_tbill_sharpe_matches_site_metrics(node_output):
    site = json.loads((PUBLIC_DATA_DIR / "site" / "metrics.json").read_text())["series"]["strategy"]
    baseline = next(r for r in node_output["results"] if r["params"]["momentumWindow"] == 60 and r["params"]["volatilityWindow"] == 20)
    assert baseline["metrics"]["sharpeTbill"] == pytest.approx(site["sharpe_tbill"], abs=1e-8)


def test_statistics_functions_match_python(node_output):
    stats = node_output["stats"]
    normal = NormalDist()
    np.testing.assert_allclose(stats["cdf"], [normal.cdf(x) for x in (-3, -1, 0, 0.5, 2.5)], rtol=0, atol=1e-12)
    np.testing.assert_allclose(stats["inv"], [normal.inv_cdf(p) for p in (0.001, 0.025, 0.5, 0.9, 0.999)], rtol=0, atol=1e-9)
    sample = np.array([0.01, -0.02, 0.015, 0.003, -0.007, 0.02, -0.001])
    skew, kurt = moments(sample)
    assert stats["moments"]["skew"] == pytest.approx(skew, abs=1e-12)
    assert stats["moments"]["kurtosis"] == pytest.approx(kurt, abs=1e-12)
    assert stats["psr"] == pytest.approx(probabilistic_sharpe(0.05, 0.01, 1500, -0.3, 6), abs=1e-9)
    assert stats["emax"] == pytest.approx(expected_max_sharpe(6, 1e-4), abs=1e-9)
    assert stats["dsr"] == pytest.approx(deflated_sharpe(0.05, 1500, -0.3, 6, 6, 1e-4), abs=1e-9)
    assert not math.isnan(stats["dsr"])
