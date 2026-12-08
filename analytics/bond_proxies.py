"""
analytics/bond_proxies.py
=========================
Daily Treasury total returns rebuilt from published yields, so the rule can be
tested before its funds existed (SHY, IEF and TLT launched in 2002).

Method (fixed in advance, not tuned)
------------------------------------
Each fund is stood in for by a *constant-maturity par bond*: every day the
portfolio holds a newly issued Treasury paying a semi-annual coupon equal to
yesterday's yield, at the fund's current weighted-average maturity:

    SHY ≈ 1.94 years    IEF ≈ 8.5 years    TLT ≈ 26.07 years

(iShares fund facts, December 2026; see data/external/ishares/fund_facts.json).

Yesterday's par bond is repriced at today's yield for its now slightly shorter
maturity, and the coupon accrued over those days is added:

    r_t = P(y_t(M - Δ); c = y_{t-1}(M), M - Δ) - 1 + y_{t-1}(M)·Δ,    Δ = calendar days / 365.25

y_t(M - Δ) is read off today's curve using its local slope at M (measured over
the last quarter-year of maturity), so the "roll-down" a real bond earns as it
ages along an upward-sloping curve is included.

    P(y; c, n) = c/y · (1 - (1 + y/2)^(-2n)) + (1 + y/2)^(-2n)

This is the standard way to turn a yield history into bond returns (see, for
example, Swinkels 2019, "Data: International government bond returns since
1947", Data in Brief). A 0.15% a year fee, each fund's expense ratio, is taken
off daily so the stand-ins are comparable with the funds.

Yields come from the Federal Reserve's constant-maturity series (FRED DGS1,
DGS2, DGS3, DGS5, DGS7, DGS10, DGS20, DGS30). On each day the yield at the
target maturity is interpolated linearly between the nearest published
maturities; beyond the longest one published that day it is held flat. The
20-year series has a gap from 1987 to 1993 (the 30-year fills it) and the
30-year starts in 1977 (before that the 20-year is used flat). A missing
daily quote is carried forward only when the 10-year quote exists that day,
so the trading calendar follows the 10-year series.

Limits, stated wherever these numbers are shown: the stand-ins ignore the
funds' exact holdings, their spread of maturities, their trading, and
taxes; the 1960s-1970s market was less liquid than today, so the
2 bp trading cost is likely too low for those years (the break-even cost is
reported for that reason).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from analytics.site_data import load_fred

TENORS = {"DGS1": 1.0, "DGS2": 2.0, "DGS3": 3.0, "DGS5": 5.0, "DGS7": 7.0, "DGS10": 10.0, "DGS20": 20.0, "DGS30": 30.0}
PROXY_MATURITY_YEARS = {"SHY": 1.94, "IEF": 8.5, "TLT": 26.07}
EXPENSE_RATIO = 0.0015
DAYS_PER_YEAR = 365.25
SLOPE_STEP_YEARS = 0.25  # local curve slope for roll-down, measured over the last quarter-year of maturity


def load_yield_panel() -> pd.DataFrame:
    """Constant-maturity yields (decimal) on every day the 10-year is published."""
    panel = pd.concat([load_fred(series) for series in TENORS], axis=1).sort_index() / 100.0
    calendar = panel["DGS10"].dropna().index
    # Carry a tenor's last quote forward over isolated missing days only (≤ 5
    # trading days); long gaps (DGS20 1987-1993) stay missing.
    return panel.ffill(limit=5).reindex(calendar)


def interpolate_yield(panel: pd.DataFrame, maturity: float) -> pd.Series:
    """Linear interpolation across the maturities published on each day."""
    tenors = np.array([TENORS[c] for c in panel.columns])
    values = panel.to_numpy()
    out = np.full(len(panel), np.nan)
    for i, row in enumerate(values):
        have = ~np.isnan(row)
        if not have.any():
            continue
        x, y = tenors[have], row[have]
        out[i] = np.interp(maturity, x, y)  # flat beyond either end
    return pd.Series(out, index=panel.index)


def par_bond_price(y: np.ndarray, coupon: np.ndarray, years: float | np.ndarray) -> np.ndarray:
    """Price per 1 of face of a semi-annual bond at yield ``y`` (decimals)."""
    periods = 2.0 * np.asarray(years)
    discount = (1.0 + y / 2.0) ** (-periods)
    with np.errstate(divide="ignore", invalid="ignore"):
        annuity = np.where(np.abs(y) > 1e-12, (1.0 - discount) / y, periods / 2.0)
    return coupon * annuity + discount


def modified_duration(y: np.ndarray, maturity: float) -> np.ndarray:
    """Modified duration of a par bond (coupon = yield), semi-annual."""
    y = np.asarray(y, dtype=float)
    n = 2.0 * maturity
    with np.errstate(divide="ignore", invalid="ignore"):
        d = (1.0 / y) * (1.0 - (1.0 + y / 2.0) ** (-n))
    return np.where(np.abs(y) > 1e-9, d, maturity)


def proxy_returns(yld: pd.Series, maturity: float, slope: pd.Series | None = None,
                  expense_ratio: float = EXPENSE_RATIO) -> pd.Series:
    """Daily total return of a constant-maturity par bond held one day at a time.

    ``slope`` is the curve's slope at the target maturity (yield per year of
    maturity). The aged bond is repriced at today's yield for its *shorter*
    maturity, y_t(M) - slope·Δ, which captures roll-down along the curve.
    """
    y_prev = yld.shift(1).to_numpy()
    dt = yld.index.to_series().diff().dt.days.to_numpy() / DAYS_PER_YEAR
    y_now = yld.to_numpy() - (0.0 if slope is None else slope.to_numpy() * dt)
    price = par_bond_price(y_now, y_prev, maturity - dt)
    r = price - 1.0 + y_prev * dt - expense_ratio * dt
    return pd.Series(r, index=yld.index)


def build_proxies() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Return (total-return index, daily returns, yields) for SHY/IEF/TLT stand-ins."""
    panel = load_yield_panel()
    yields = pd.DataFrame({t: interpolate_yield(panel, m) for t, m in PROXY_MATURITY_YEARS.items()})
    shorter = pd.DataFrame({t: interpolate_yield(panel, m - SLOPE_STEP_YEARS) for t, m in PROXY_MATURITY_YEARS.items()})
    slopes = (yields - shorter) / SLOPE_STEP_YEARS
    if yields.isna().any().any():
        raise ValueError("A stand-in yield is missing on a trading day")
    returns = pd.DataFrame({t: proxy_returns(yields[t], m, slopes[t]) for t, m in PROXY_MATURITY_YEARS.items()}).iloc[1:]
    index = (1 + returns).cumprod() * 100.0
    index = pd.concat([pd.DataFrame([[100.0] * 3], index=[yields.index[0]], columns=returns.columns), index])
    return index, returns, yields
