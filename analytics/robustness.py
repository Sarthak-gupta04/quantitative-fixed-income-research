"""
analytics/robustness.py
=======================
Backtest-overfitting diagnostics for the six pre-specified configurations.

* Probabilistic Sharpe Ratio (PSR) — Bailey & López de Prado (2012):
  probability that the true Sharpe ratio exceeds a threshold, given sample
  length, skewness and kurtosis of the returns.
* Deflated Sharpe Ratio (DSR) — Bailey & López de Prado (2014): PSR whose
  threshold is the Sharpe ratio expected from the *best of N* unskilled
  trials, so it penalises the number of variants tried.
* Probability of Backtest Overfitting (PBO) — Bailey, Borwein, López de Prado
  & Zhu (2017), combinatorially symmetric cross-validation (CSCV): how often
  the in-sample best configuration ranks below the median out of sample.

Sharpe ratios are computed on daily returns in excess of 3-month T-bills
(the more demanding convention); results on the baseline 0% convention are
reported alongside. All configurations share the common evaluation window
used by the sensitivity analysis.

Run:  python -m analytics.robustness   (writes public/data/site/robustness.json)
"""

from __future__ import annotations

import itertools
import json
import math
from datetime import datetime, timezone
from statistics import NormalDist

import numpy as np
import pandas as pd

from analytics.backtest import evaluate_from_date, run_backtest
from analytics.config import ANNUALIZATION_FACTOR, DEFAULT_STRATEGY_PARAMETERS, PROJECT_ROOT, SENSITIVITY_PARAMETER_GRID
from analytics.sensitivity import configuration_id
from analytics.signals import load_processed
from analytics.site_data import SITE_DIR, load_fred, tbill_daily_returns

EULER_GAMMA = 0.5772156649015329
NORMAL = NormalDist()


def sharpe(returns: np.ndarray) -> float:
    """Per-period (non-annualised) Sharpe ratio."""
    std = returns.std(ddof=1)
    return float(returns.mean() / std) if std > 0 else 0.0


def moments(returns: np.ndarray) -> tuple[float, float]:
    """Sample skewness and (non-excess) kurtosis, population formulas."""
    centred = returns - returns.mean()
    m2 = float((centred ** 2).mean())
    return float((centred ** 3).mean() / m2 ** 1.5), float((centred ** 4).mean() / m2 ** 2)


def probabilistic_sharpe(sr: float, threshold: float, n: int, skew: float, kurt: float) -> float:
    """PSR = Φ( (SR − SR*)·√(n−1) / √(1 − γ3·SR + (γ4−1)/4·SR²) ), per-period units."""
    denominator = 1 - skew * sr + (kurt - 1) / 4 * sr ** 2
    return NORMAL.cdf((sr - threshold) * math.sqrt(n - 1) / math.sqrt(denominator))


def expected_max_sharpe(trials: int, variance_of_sharpes: float) -> float:
    """Expected maximum Sharpe of `trials` unskilled strategies (False Strategy Theorem).

    SR* = √V · [ (1−γ)·Φ⁻¹(1 − 1/N) + γ·Φ⁻¹(1 − 1/(N·e)) ]; zero for a single trial.
    """
    if trials <= 1:
        return 0.0
    return math.sqrt(variance_of_sharpes) * (
        (1 - EULER_GAMMA) * NORMAL.inv_cdf(1 - 1 / trials) + EULER_GAMMA * NORMAL.inv_cdf(1 - 1 / (trials * math.e))
    )


def deflated_sharpe(sr: float, n: int, skew: float, kurt: float, trials: int, variance_of_sharpes: float) -> float:
    return probabilistic_sharpe(sr, expected_max_sharpe(trials, variance_of_sharpes), n, skew, kurt)


def probability_of_backtest_overfitting(matrix: np.ndarray, blocks: int = 16) -> dict:
    """CSCV estimate of PBO for a T×N matrix of per-period returns (N configurations).

    Rows are split into `blocks` contiguous groups; every combination of half
    the groups forms an in-sample set and its complement the out-of-sample
    set. For each split the in-sample best (by Sharpe) is ranked out of
    sample; λ = logit(relative rank). PBO = share of splits with λ ≤ 0.
    """
    if blocks % 2:
        raise ValueError("blocks must be even")
    t, n = matrix.shape
    if n < 2:
        raise ValueError("PBO needs at least two configurations")
    groups = np.array_split(np.arange(t - t % blocks), blocks)
    logits = []
    for chosen in itertools.combinations(range(blocks), blocks // 2):
        is_rows = np.concatenate([groups[g] for g in chosen])
        oos_rows = np.concatenate([groups[g] for g in range(blocks) if g not in chosen])
        is_sr = np.array([sharpe(matrix[is_rows, j]) for j in range(n)])
        oos_sr = np.array([sharpe(matrix[oos_rows, j]) for j in range(n)])
        best = int(np.argmax(is_sr))
        rank = (oos_sr < oos_sr[best]).sum() + 1  # 1 = worst, n = best
        omega = rank / (n + 1)
        logits.append(math.log(omega / (1 - omega)))
    logits_array = np.array(logits)
    return {"pbo": float((logits_array <= 0).mean()), "splits": int(len(logits_array)), "blocks": blocks,
            "median_logit": float(np.median(logits_array))}


def build_robustness() -> dict:
    prices, returns = load_processed()
    runs = [(p, run_backtest(prices, returns, p)) for p in SENSITIVITY_PARAMETER_GRID]
    common_start = max(run.first_investable_date for _, run in runs)
    windows = [(p, evaluate_from_date(run, common_start)) for p, run in runs]
    dates = windows[0][1].net_daily_returns.index
    base = windows[0][1].nav_base_date
    cash = tbill_daily_returns(pd.DatetimeIndex([base, *dates]), load_fred("DTB3")).iloc[1:]
    ids = [configuration_id(p) for p, _ in windows]
    net = pd.DataFrame({configuration_id(p): w.net_daily_returns for p, w in windows})
    excess = net.sub(cash, axis=0)
    baseline_id = configuration_id(DEFAULT_STRATEGY_PARAMETERS)

    def evaluate(frame: pd.DataFrame, label: str) -> dict:
        srs = {c: sharpe(frame[c].to_numpy()) for c in ids}
        variance = float(np.var(list(srs.values()), ddof=1))
        r = frame[baseline_id].to_numpy()
        skew, kurt = moments(r)
        n = len(r)
        sr = srs[baseline_id]
        trial_counts = [1, 2, 6, 10, 20, 50, 100, 250, 1000]
        return {
            "convention": label,
            "observations": n,
            "baseline_sharpe_annualised": sr * math.sqrt(ANNUALIZATION_FACTOR),
            "sharpe_by_configuration_annualised": {c: v * math.sqrt(ANNUALIZATION_FACTOR) for c, v in srs.items()},
            "variance_of_trial_sharpes_daily": variance,
            "skewness": skew, "kurtosis": kurt,
            "psr_vs_zero": probabilistic_sharpe(sr, 0.0, n, skew, kurt),
            "dsr_six_trials": deflated_sharpe(sr, n, skew, kurt, len(ids), variance),
            "expected_max_sharpe_six_trials_annualised": expected_max_sharpe(len(ids), variance) * math.sqrt(ANNUALIZATION_FACTOR),
            "dsr_by_trials": [{"trials": k, "expected_max_sharpe_annualised": expected_max_sharpe(k, variance) * math.sqrt(ANNUALIZATION_FACTOR),
                               "dsr": deflated_sharpe(sr, n, skew, kurt, k, variance)} for k in trial_counts],
            "pbo": probability_of_backtest_overfitting(frame[ids].to_numpy()),
        }

    return {
        "meta": {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "window": {"start_date": common_start.date().isoformat(), "end_date": dates[-1].date().isoformat()},
            "configurations": ids, "baseline_configuration_id": baseline_id,
            "trials_assumption": "The six pre-specified configurations are treated as the number of trials. If more variants were explored "
                                 "informally, the true penalty is larger; dsr_by_trials shows how the result changes with the trial count.",
            "references": [
                "Bailey & López de Prado (2012), The Sharpe Ratio Efficient Frontier — probabilistic Sharpe ratio.",
                "Bailey & López de Prado (2014), The Deflated Sharpe Ratio, Journal of Portfolio Management.",
                "Bailey, Borwein, López de Prado & Zhu (2017), The Probability of Backtest Overfitting, Journal of Computational Finance.",
            ],
            "note": "Sharpe ratios are per-day in the formulas and annualised (×√252) only for display. Kurtosis is non-excess.",
        },
        "tbill_excess": evaluate(excess, "Daily returns in excess of 3-month T-bills (DTB3)"),
        "zero_risk_free": evaluate(net, "Daily returns with a 0% risk-free rate (baseline convention)"),
    }


def main() -> None:
    result = build_robustness()
    SITE_DIR.mkdir(parents=True, exist_ok=True)
    path = SITE_DIR / "robustness.json"
    path.write_text(json.dumps(result, indent=1, allow_nan=False), encoding="utf-8")
    print(f"Wrote {path.relative_to(PROJECT_ROOT)}")
    for key in ("tbill_excess", "zero_risk_free"):
        r = result[key]
        print(f"{key}: SR {r['baseline_sharpe_annualised']:.3f}  PSR {r['psr_vs_zero']:.3f}  DSR(6) {r['dsr_six_trials']:.3f}  PBO {r['pbo']['pbo']:.3f}")
        print("   DSR by trials:", [(d['trials'], round(d['dsr'], 3)) for d in r["dsr_by_trials"]])


if __name__ == "__main__":
    main()
