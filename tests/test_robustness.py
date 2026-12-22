"""Tests for the backtest-overfitting diagnostics (analytics/robustness.py)."""

import json
import math

import numpy as np
import pytest

from analytics.config import PUBLIC_DATA_DIR
from analytics.robustness import (
    deflated_sharpe, expected_max_sharpe, moments, probabilistic_sharpe, probability_of_backtest_overfitting, sharpe,
)


def test_psr_is_one_half_when_sharpe_equals_threshold():
    assert probabilistic_sharpe(0.05, 0.05, 1000, 0.0, 3.0) == pytest.approx(0.5)


def test_psr_matches_closed_form_for_normal_returns():
    sr, n = 0.1, 500
    expected = 0.5 * (1 + math.erf(sr * math.sqrt(n - 1) / math.sqrt(1 + sr ** 2 / 2) / math.sqrt(2)))
    assert probabilistic_sharpe(sr, 0.0, n, 0.0, 3.0) == pytest.approx(expected)


def test_negative_skew_and_fat_tails_reduce_confidence():
    normal = probabilistic_sharpe(0.08, 0.0, 800, 0.0, 3.0)
    assert probabilistic_sharpe(0.08, 0.0, 800, -1.0, 3.0) < normal
    assert probabilistic_sharpe(0.08, 0.0, 800, 0.0, 10.0) < normal


def test_expected_max_sharpe_grows_with_trials_and_dispersion():
    assert expected_max_sharpe(1, 0.01) == 0.0
    values = [expected_max_sharpe(k, 0.01) for k in (2, 10, 100, 1000)]
    assert values == sorted(values)
    assert expected_max_sharpe(10, 0.04) == pytest.approx(2 * expected_max_sharpe(10, 0.01))


def test_expected_max_sharpe_approximates_simulated_maximum():
    rng = np.random.default_rng(1)
    trials, sigma = 50, 0.1
    simulated = rng.normal(0, sigma, size=(20000, trials)).max(axis=1).mean()
    assert expected_max_sharpe(trials, sigma ** 2) == pytest.approx(simulated, rel=0.03)


def test_deflated_sharpe_falls_as_trials_rise():
    values = [deflated_sharpe(0.06, 2000, 0.0, 3.0, k, 1e-4) for k in (1, 6, 50, 500)]
    assert values == sorted(values, reverse=True)
    assert values[0] == pytest.approx(probabilistic_sharpe(0.06, 0.0, 2000, 0.0, 3.0))


def test_moments_of_symmetric_sample():
    skew, kurt = moments(np.array([-2.0, -1.0, 0.0, 1.0, 2.0]))
    assert skew == pytest.approx(0.0)
    assert kurt == pytest.approx(1.7)


def test_pbo_near_one_half_for_pure_noise():
    rng = np.random.default_rng(7)
    results = [probability_of_backtest_overfitting(rng.normal(0, 0.01, size=(1000, 8)), blocks=10) for _ in range(30)]
    assert results[0]["splits"] == math.comb(10, 5)
    assert 0.4 < np.mean([r["pbo"] for r in results]) < 0.6


def test_pbo_near_zero_when_one_configuration_truly_dominates():
    rng = np.random.default_rng(3)
    matrix = rng.normal(0, 0.01, size=(3200, 6))
    matrix[:, 2] += 0.004
    assert probability_of_backtest_overfitting(matrix, blocks=10)["pbo"] < 0.05


def test_pbo_rejects_odd_blocks():
    with pytest.raises(ValueError):
        probability_of_backtest_overfitting(np.zeros((100, 3)), blocks=5)


def test_published_robustness_file_is_consistent():
    data = json.loads((PUBLIC_DATA_DIR / "site" / "robustness.json").read_text())
    sensitivity = json.loads((PUBLIC_DATA_DIR / "sensitivity.json").read_text())
    metrics = json.loads((PUBLIC_DATA_DIR / "site" / "metrics.json").read_text())
    settings = json.loads((PUBLIC_DATA_DIR / "site" / "settings_map.json").read_text())
    # One window everywhere: the published rule's own.
    assert data["meta"]["window"]["start_date"] == sensitivity["methodology"]["common_evaluation_start_date"] == "2004-01-02"
    assert settings["panels"]["real"]["start"] == "2004-01-02"
    zero = data["zero_risk_free"]
    saved = {r["configuration_id"]: r["metrics"]["sharpe_ratio"] for r in sensitivity["results"]}
    for config, value in saved.items():
        assert zero["sharpe_by_configuration_annualised"][config] == pytest.approx(value, abs=1e-6)
    # Every setting of the 35-cell map counts as a trial, and the baseline Sharpe is the headline Sharpe.
    tb = data["tbill_excess"]
    assert tb["trials"] == len(settings["panels"]["real"]["cells"]) == 35
    assert set(data["meta"]["pre_publication_shortlist"]) <= set(data["meta"]["configurations"])
    assert tb["baseline_sharpe_annualised"] == pytest.approx(metrics["series"]["strategy"]["sharpe_tbill"], abs=1e-9)
    cells = {f"mom_{c['momentum']}_vol_{c['volatility']}": c["sharpe_tbill"] for c in settings["panels"]["real"]["cells"]}
    for config, value in tb["sharpe_by_configuration_annualised"].items():
        assert value == pytest.approx(cells[config], abs=1e-4)
    assert next(d for d in tb["dsr_by_trials"] if d["trials"] == tb["trials"])["dsr"] == pytest.approx(tb["dsr"])
    for block in (data["tbill_excess"], zero):
        assert 0 <= block["pbo"]["pbo"] <= 1
        dsr = [d["dsr"] for d in block["dsr_by_trials"]]
        assert dsr == sorted(dsr, reverse=True)
        assert block["dsr_by_trials"][0]["dsr"] == pytest.approx(block["psr_vs_zero"])
    assert data["tbill_excess"]["baseline_sharpe_annualised"] < zero["baseline_sharpe_annualised"]


def test_sharpe_of_constant_series_is_zero():
    assert sharpe(np.ones(10)) == 0.0
