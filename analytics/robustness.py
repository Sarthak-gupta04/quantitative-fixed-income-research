"""
analytics/robustness.py
=======================
Backtest-overfitting diagnostics over every setting of the rule that was run.

The trial count is the full 35-cell look-back × volatility grid of
analytics/settings_map.py (which contains the six configurations examined
before publication), so the multiple-testing penalty covers every setting the
site reports, not only the pre-publication shortlist.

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
(the convention used everywhere on the site); results on a 0% risk-free rate
are kept for reference. Every setting is measured over the published rule's
own window (2 Jan 2004 onwards; longer look-backs warm up on 2002-2003
prices), so the baseline Sharpe and PSR here are the headline figures.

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

from analytics.config import ANNUALIZATION_FACTOR, DEFAULT_STRATEGY_PARAMETERS, PROJECT_ROOT, SENSITIVITY_PARAMETER_GRID
from analytics.sensitivity import configuration_id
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
    Sharpe ratios per split come from per-block sums, so the 12,870 splits of
    16 blocks are exact and fast for any number of configurations.
    """
    if blocks % 2:
        raise ValueError("blocks must be even")
    t, n = matrix.shape
    if n < 2:
        raise ValueError("PBO needs at least two configurations")
    groups = np.array_split(np.arange(t - t % blocks), blocks)
    count = np.array([len(g) for g in groups], dtype=float)
    total = np.array([matrix[g].sum(axis=0) for g in groups])            # blocks × n
    squares = np.array([(matrix[g] ** 2).sum(axis=0) for g in groups])   # blocks × n
    chosen = np.array(list(itertools.combinations(range(blocks), blocks // 2)))
    mask = np.zeros((len(chosen), blocks), dtype=bool)
    mask[np.arange(len(chosen))[:, None], chosen] = True

    def split_sharpe(rows: np.ndarray) -> np.ndarray:
        k = rows.astype(float) @ count
        s1 = rows.astype(float) @ total
        s2 = rows.astype(float) @ squares
        mean = s1 / k[:, None]
        var = (s2 - k[:, None] * mean ** 2) / (k[:, None] - 1)
        return np.where(var > 0, mean / np.sqrt(np.maximum(var, 1e-300)), 0.0)

    is_sr, oos_sr = split_sharpe(mask), split_sharpe(~mask)
    best = is_sr.argmax(axis=1)
    rank = (oos_sr < oos_sr[np.arange(len(best)), best][:, None]).sum(axis=1) + 1  # 1 = worst, n = best
    omega = rank / (n + 1)
    logits = np.log(omega / (1 - omega))
    return {"pbo": float((logits <= 0).mean()), "splits": int(len(logits)), "blocks": blocks,
            "median_logit": float(np.median(logits))}


def build_robustness() -> dict:
    from analytics.settings_map import run_grid
    from analytics.warmup import MAIN_START, load_extended

    _, returns = load_extended()
    grid = run_grid(panels=("real",))
    starts = {out["first_investable_date"] for *_, out in grid}
    if starts != {MAIN_START}:
        raise AssertionError(f"Every setting must start on {MAIN_START.date()}: {sorted(starts)}")
    net = pd.DataFrame({f"mom_{m}_vol_{v}": out["net"] for _, m, v, out in grid})
    dates = net.index
    base = returns.index[returns.index.get_loc(dates[0]) - 1]
    cash = tbill_daily_returns(pd.DatetimeIndex([base, *dates]), load_fred("DTB3")).iloc[1:]
    excess = net.sub(cash, axis=0)
    ids = list(net.columns)
    baseline_id = configuration_id(DEFAULT_STRATEGY_PARAMETERS)
    shortlist = [configuration_id(p) for p in SENSITIVITY_PARAMETER_GRID]
    trials = len(ids)

    def evaluate(frame: pd.DataFrame, label: str) -> dict:
        srs = {c: sharpe(frame[c].to_numpy()) for c in ids}
        variance = float(np.var(list(srs.values()), ddof=1))
        r = frame[baseline_id].to_numpy()
        skew, kurt = moments(r)
        n = len(r)
        sr = srs[baseline_id]
        trial_counts = sorted({1, 2, 6, 10, trials, 50, 100, 250, 1000})
        return {
            "convention": label,
            "observations": n,
            "baseline_sharpe_annualised": sr * math.sqrt(ANNUALIZATION_FACTOR),
            "sharpe_by_configuration_annualised": {c: v * math.sqrt(ANNUALIZATION_FACTOR) for c, v in srs.items()},
            "variance_of_trial_sharpes_daily": variance,
            "skewness": skew, "kurtosis": kurt,
            "psr_vs_zero": probabilistic_sharpe(sr, 0.0, n, skew, kurt),
            "trials": trials,
            "dsr": deflated_sharpe(sr, n, skew, kurt, trials, variance),
            "expected_max_sharpe_annualised": expected_max_sharpe(trials, variance) * math.sqrt(ANNUALIZATION_FACTOR),
            "dsr_by_trials": [{"trials": k, "expected_max_sharpe_annualised": expected_max_sharpe(k, variance) * math.sqrt(ANNUALIZATION_FACTOR),
                               "dsr": deflated_sharpe(sr, n, skew, kurt, k, variance)} for k in trial_counts],
            "pbo": probability_of_backtest_overfitting(frame[ids].to_numpy()),
            "pbo_pre_publication_shortlist": probability_of_backtest_overfitting(frame[shortlist].to_numpy()),
        }

    return {
        "meta": {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "window": {"start_date": dates[0].date().isoformat(), "end_date": dates[-1].date().isoformat()},
            "configurations": ids, "baseline_configuration_id": baseline_id,
            "pre_publication_shortlist": shortlist,
            "trials_assumption": f"All {trials} look-back × volatility settings run for the settings map count as trials. They include "
                                 "the six configurations examined before publication. dsr_by_trials shows how the result changes "
                                 "with the trial count.",
            "references": [
                "Bailey & López de Prado (2012), The Sharpe Ratio Efficient Frontier — probabilistic Sharpe ratio.",
                "Bailey & López de Prado (2014), The Deflated Sharpe Ratio, Journal of Portfolio Management.",
                "Bailey, Borwein, López de Prado & Zhu (2017), The Probability of Backtest Overfitting, Journal of Computational Finance.",
            ],
            "note": "Sharpe ratios are per-day in the formulas and annualised (×√252) only for display. Kurtosis is non-excess.",
        },
        "tbill_excess": evaluate(excess, "Daily returns in excess of 3-month T-bills (DTB3)"),
        "zero_risk_free": evaluate(net, "Daily returns with a 0% risk-free rate (reference only)"),
    }


def main() -> None:
    result = build_robustness()
    SITE_DIR.mkdir(parents=True, exist_ok=True)
    path = SITE_DIR / "robustness.json"
    path.write_text(json.dumps(result, indent=1, allow_nan=False), encoding="utf-8")
    print(f"Wrote {path.relative_to(PROJECT_ROOT)}")
    for key in ("tbill_excess", "zero_risk_free"):
        r = result[key]
        print(f"{key}: SR {r['baseline_sharpe_annualised']:.3f}  PSR {r['psr_vs_zero']:.3f}  DSR({r['trials']}) {r['dsr']:.3f}  "
              f"PBO {r['pbo']['pbo']:.3f} (shortlist {r['pbo_pre_publication_shortlist']['pbo']:.3f})")
        print("   DSR by trials:", [(d['trials'], round(d['dsr'], 3)) for d in r["dsr_by_trials"]])


if __name__ == "__main__":
    main()
