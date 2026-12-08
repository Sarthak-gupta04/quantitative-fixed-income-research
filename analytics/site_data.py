"""
analytics/site_data.py
======================
Build the data layer for the redesigned website (``public/data/site/``).

Every figure is derived from the validated baseline backtest
(``analytics.backtest.run_backtest``) and the external source snapshot in
``data/external/`` (see its README and manifest). Nothing here changes the
strategy, its parameters or the existing ``public/data/*.json`` outputs.

Outputs
-------
growth.json     Growth of $10,000: strategy, AGG, S&P 500 (SPY), T-bill cash,
                and the inflation line (CPI) — monthly.
metrics.json    Headline metrics with a real T-bill risk-free rate, inflation-
                adjusted CAGR, and calendar-year returns for all four series.
crises.json     Data-defined stress episodes with strategy/AGG/SPY/cash results.
curve.json      Monthly Treasury par yield curve, all tenors, with recessions.
funds.json      Fund facts (iShares) plus per-fund historical statistics.
game.json       One row per rebalance: plain-language clues, model weights,
                and the holding-period returns that followed.

Run after the baseline pipeline:  python -m analytics.site_data
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from analytics.backtest import BacktestRun, run_backtest
from analytics.config import ANNUALIZATION_FACTOR, BENCHMARK, PROJECT_ROOT, PUBLIC_DATA_DIR, TICKERS, TICKER_NAMES
from analytics.metrics import annualized_return, annualized_volatility, max_drawdown
from analytics.signals import load_processed

EXTERNAL = PROJECT_ROOT / "data" / "external"
SITE_DIR = PUBLIC_DATA_DIR / "site"
START_DOLLARS = 10_000.0
SERIES = ("strategy", "agg", "spy", "cash")
SERIES_LABELS = {
    "strategy": "Strategy (after costs)",
    "agg": "AGG · U.S. bond market",
    "spy": "SPY · S&P 500 stocks",
    "cash": "Cash · 3-month T-bills",
}


# ---------------------------------------------------------------------------
# Source loading
# ---------------------------------------------------------------------------

def load_external_close(ticker: str) -> pd.Series:
    frame = pd.read_csv(EXTERNAL / "yahoo" / f"{ticker}.csv", index_col=0, parse_dates=True)
    return frame["Adj Close"].rename(ticker)


def load_fred(series: str) -> pd.Series:
    frame = pd.read_csv(EXTERNAL / "fred" / f"{series}.csv")
    frame.columns = ["date", series]
    values = pd.to_numeric(frame[series], errors="coerce")
    return pd.Series(values.to_numpy(), index=pd.to_datetime(frame["date"]), name=series)


def tbill_daily_returns(dates: pd.DatetimeIndex, discount_rate_pct: pd.Series) -> pd.Series:
    """Daily cash return earned between consecutive trading dates.

    DTB3 is quoted on a discount basis. It is converted to a bond-equivalent
    yield, BEY = 365·d / (360 − 91·d), and the rate known at the *previous*
    trading date accrues over the calendar days to the current date:
    r_t = (1 + BEY_{t-1})^(days/365) − 1. Missing quotes (holidays) carry the
    last published value forward; no future quote is ever used.
    """
    d = discount_rate_pct.sort_index() / 100.0
    bey = (365 * d / (360 - 91 * d)).dropna()
    known = bey.reindex(bey.index.union(dates)).ffill().reindex(dates)
    previous_rate = known.shift(1)
    days = dates.to_series().diff().dt.days
    out = (1 + previous_rate) ** (days / 365.0) - 1
    return pd.Series(out.to_numpy(), index=dates, name="cash")


def nav_from(returns: pd.Series, base_date: pd.Timestamp) -> pd.Series:
    nav = (1 + returns).cumprod()
    return pd.concat([pd.Series([1.0], index=[base_date]), nav]).rename(returns.name)


def build_universe(run: BacktestRun, returns: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Daily returns and NAVs (base 1.0 at the NAV base date) for all four series."""
    dates = run.net_daily_returns.index
    spy = load_external_close("SPY").pct_change().reindex(dates)
    if spy.isna().any():
        raise ValueError("SPY is missing returns on backtest trading dates")
    with_base = pd.DatetimeIndex([run.nav_base_date, *dates])
    cash = tbill_daily_returns(with_base, load_fred("DTB3")).iloc[1:]
    if cash.isna().any():
        raise ValueError("T-bill rate unavailable on a backtest date")
    daily = pd.DataFrame({
        "strategy": run.net_daily_returns,
        "agg": run.benchmark_daily_returns,
        "spy": spy,
        "cash": cash,
    })
    navs = pd.DataFrame({key: nav_from(daily[key], run.nav_base_date) for key in SERIES})
    # Cross-check: the strategy/AGG NAVs must equal the validated engine output.
    if not np.allclose(navs["strategy"].to_numpy(), run.net_nav.to_numpy(), rtol=0, atol=1e-12):
        raise AssertionError("Strategy NAV does not reproduce the baseline engine")
    if not np.allclose(navs["agg"].to_numpy(), run.benchmark_nav.to_numpy(), rtol=0, atol=1e-12):
        raise AssertionError("AGG NAV does not reproduce the baseline engine")
    return daily, navs


# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------

def excess_sharpe(returns: pd.Series, cash: pd.Series) -> float:
    excess = returns - cash
    std = excess.std(ddof=1)
    return float(excess.mean() / std * math.sqrt(ANNUALIZATION_FACTOR)) if std > 0 else float("nan")


def cpi_monthly() -> pd.Series:
    cpi = load_fred("CPIAUCSL").dropna()
    cpi.index = cpi.index.to_period("M")
    return cpi


def real_cagr(nav: pd.Series, cpi: pd.Series) -> dict:
    """Inflation-adjusted CAGR over whole months covered by both NAV and CPI.

    The NAV at each month's last trading date is deflated by that month's CPI
    (monthly average index). The window starts at the base month and ends at
    the latest month with a published CPI value.
    """
    month_end = nav.groupby(nav.index.to_period("M")).last()
    common = month_end.index.intersection(cpi.index)
    start, end = common.min(), common.max()
    months = (end - start).n
    nominal = month_end[end] / month_end[start]
    inflation = cpi[end] / cpi[start]
    real = nominal / inflation
    return {
        "start_month": str(start), "end_month": str(end), "months": int(months),
        "nominal_growth": float(nominal), "inflation_growth": float(inflation),
        "real_growth": float(real), "real_cagr": float(real ** (12 / months) - 1),
    }


def series_metrics(daily: pd.DataFrame, navs: pd.DataFrame, cpi: pd.Series) -> dict:
    out = {}
    for key in SERIES:
        out[key] = {
            "label": SERIES_LABELS[key],
            "final_value_of_10000": float(navs[key].iloc[-1] * START_DOLLARS),
            "cumulative_return": float(navs[key].iloc[-1] - 1),
            "cagr": annualized_return(navs[key]),
            "annualized_volatility": annualized_volatility(daily[key]),
            "max_drawdown": max_drawdown(navs[key]),
            "sharpe_rf0": None if key == "cash" else float(daily[key].mean() / daily[key].std(ddof=1) * math.sqrt(ANNUALIZATION_FACTOR)),
            "sharpe_tbill": excess_sharpe(daily[key], daily["cash"]) if key != "cash" else None,
            "real": real_cagr(navs[key], cpi),
        }
    corr = daily[["strategy", "agg", "spy"]].corr()
    return {
        "series": out,
        "correlations_daily": {f"{a}_{b}": float(corr.loc[a, b]) for a, b in (("strategy", "agg"), ("strategy", "spy"), ("agg", "spy"))},
    }


def calendar_year_returns(navs: pd.DataFrame) -> list[dict]:
    year_end = navs.groupby(navs.index.year).last()
    previous = year_end.shift(1)
    previous.iloc[0] = navs.iloc[0]  # first year starts at the NAV base
    rows = []
    for year in year_end.index:
        if year < navs.index[1].year:
            continue
        last = navs.index[-1]
        partial = year == last.year and last < pd.Timestamp(year, 12, 29)  # final year ends before late December
        rows.append({"year": int(year), "partial": bool(partial),
                     **{key: float(year_end.loc[year, key] / previous.loc[year, key] - 1) for key in SERIES}})
    return rows


# ---------------------------------------------------------------------------
# Growth of $10,000
# ---------------------------------------------------------------------------

def build_growth(navs: pd.DataFrame, cpi: pd.Series, meta: dict) -> dict:
    month_end = navs.groupby(navs.index.to_period("M")).tail(1)
    base_month = navs.index[0].to_period("M")
    rows = []
    for date, row in month_end.iterrows():
        month = date.to_period("M")
        inflation = (START_DOLLARS * cpi[month] / cpi[base_month]) if month in cpi.index else None
        rows.append({"date": date.date().isoformat(),
                     **{key: round(float(row[key] * START_DOLLARS), 2) for key in SERIES},
                     "inflation": None if inflation is None else round(float(inflation), 2)})
    return {
        "meta": {**meta,
                 "start_dollars": START_DOLLARS,
                 "base_date": navs.index[0].date().isoformat(),
                 "note": "Value of $10,000 invested at the close of the base date. Monthly points are each month's last trading day. "
                         "Strategy is net of the 2 bps traded-notional cost. AGG and SPY use adjusted close (dividends reinvested). "
                         "Cash compounds the 3-month T-bill rate. The inflation line is $10,000 grown by CPI-U; it is null where FRED has no CPI value (not yet released, and October 2025, which was never published).",
                 "labels": SERIES_LABELS},
        "monthly": rows,
    }


# ---------------------------------------------------------------------------
# Crisis episodes (dates are derived from data by fixed, documented rules)
# ---------------------------------------------------------------------------

def episode_windows(spy_close: pd.Series, ten_year: pd.Series) -> list[dict]:
    gfc_peak = spy_close.loc["2007"].idxmax()
    gfc_trough = spy_close.loc[gfc_peak:"2009-12-31"].idxmin()
    covid_peak = spy_close.loc["2020-01":"2020-02"].idxmax()
    covid_trough = spy_close.loc[covid_peak:"2020-04-30"].idxmin()
    taper_low = ten_year.loc["2013-04":"2013-05"].idxmin()
    taper_high = ten_year.loc[taper_low:"2013-09-30"].idxmax()
    return [
        {"id": "gfc", "title": "The 2008 financial crisis", "kind": "stock crash",
         "rule": "S&P 500 (SPY total return) highest close of 2007 to its lowest close before 2010.",
         "start": gfc_peak, "end": gfc_trough},
        {"id": "lag-years", "title": "2009–2012: the slow years", "kind": "where the model lagged",
         "rule": "Calendar years 2009–2012, the four-year stretch with the largest shortfall versus AGG.",
         "start": pd.Timestamp("2008-12-31"), "end": pd.Timestamp("2012-12-31")},
        {"id": "taper", "title": "The 2013 taper tantrum", "kind": "bond sell-off",
         "rule": "10-year Treasury yield lowest close of Apr–May 2013 to its highest close by Sep 2013.",
         "start": taper_low, "end": taper_high},
        {"id": "covid", "title": "The 2020 COVID crash", "kind": "stock crash",
         "rule": "S&P 500 highest close of Jan–Feb 2020 to its lowest close by Apr 2020.",
         "start": covid_peak, "end": covid_trough},
        {"id": "2022", "title": "2022: the worst year for bonds on record", "kind": "bond crash",
         "rule": "Calendar year 2022 (last close of 2021 to last close of 2022).",
         "start": pd.Timestamp("2021-12-31"), "end": pd.Timestamp("2022-12-30")},
    ]


def build_crises(run: BacktestRun, navs: pd.DataFrame, ten_year: pd.Series) -> dict:
    spy_close = load_external_close("SPY")
    weights = run.evaluation_weights
    episodes = []
    for window in episode_windows(spy_close, ten_year):
        # Snap to the last available trading date on or before each boundary.
        start = navs.index[navs.index.searchsorted(window["start"], side="right") - 1]
        end = navs.index[navs.index.searchsorted(window["end"], side="right") - 1]
        segment = navs.loc[start:end]
        rebased = segment / segment.iloc[0]
        step = max(1, len(rebased) // 120)
        path = rebased.iloc[::step]
        if path.index[-1] != rebased.index[-1]:
            path = pd.concat([path, rebased.iloc[[-1]]])
        held = weights.loc[weights.index > start].loc[:end]
        y_start = ten_year.loc[:start].dropna().iloc[-1]
        y_end = ten_year.loc[:end].dropna().iloc[-1]
        episodes.append({
            "id": window["id"], "title": window["title"], "kind": window["kind"], "rule": window["rule"],
            "start_date": start.date().isoformat(), "end_date": end.date().isoformat(),
            "trading_days": int(len(segment) - 1),
            "returns": {key: float(rebased[key].iloc[-1] - 1) for key in SERIES},
            "max_drawdown": {key: max_drawdown(segment[key]) for key in SERIES},
            "value_of_10000": {key: round(float(rebased[key].iloc[-1] * START_DOLLARS), 2) for key in SERIES},
            "average_allocation": {t: float(held[t].mean()) for t in TICKERS},
            "ten_year_yield": {"start": float(y_start), "end": float(y_end), "change_pp": float(y_end - y_start)},
            "path": [{"date": d.date().isoformat(), **{k: round(float(v), 6) for k, v in row.items()}} for d, row in path.iterrows()],
        })
    return {
        "meta": {"note": "Episode boundaries come from fixed rules applied to the data (see each 'rule'), snapped to trading dates. "
                         "Returns run from the close of start_date to the close of end_date. Allocation is the average effective model weight "
                         "over the episode. Path values are rebased to 1.0 at start_date and sampled to about 120 points."},
        "episodes": episodes,
    }


# ---------------------------------------------------------------------------
# Treasury curve (all tenors) with recessions
# ---------------------------------------------------------------------------

TENORS = [("1 Mo", "1M", 1 / 12), ("3 Mo", "3M", 0.25), ("6 Mo", "6M", 0.5), ("1 Yr", "1Y", 1), ("2 Yr", "2Y", 2),
          ("3 Yr", "3Y", 3), ("5 Yr", "5Y", 5), ("7 Yr", "7Y", 7), ("10 Yr", "10Y", 10), ("20 Yr", "20Y", 20), ("30 Yr", "30Y", 30)]


def build_curve() -> dict:
    curve = pd.read_csv(EXTERNAL / "treasury" / "par_yield_all.csv", index_col=0, parse_dates=True).sort_index()
    if not curve.index.is_unique:
        raise ValueError("Duplicate Treasury dates")
    monthly = curve.groupby(curve.index.to_period("M")).tail(1)
    recession = load_fred("USREC").dropna()
    recession.index = recession.index.to_period("M")
    fed = load_fred("FEDFUNDS").dropna()
    fed.index = fed.index.to_period("M")
    rows = []
    for date, row in monthly.iterrows():
        month = date.to_period("M")
        yields = [None if pd.isna(row[col]) else float(row[col]) for col, _, _ in TENORS]
        two, ten = row["2 Yr"], row["10 Yr"]
        rows.append({
            "date": date.date().isoformat(), "yields": yields,
            "slope_2s10s": None if pd.isna(two) or pd.isna(ten) else round(float(ten - two), 4),
            "inverted": bool(not pd.isna(two) and not pd.isna(ten) and ten < two),
            "recession": None if month not in recession.index else bool(recession[month] == 1),
            "fed_funds": None if month not in fed.index else float(fed[month]),
        })
    return {
        "meta": {"source": "U.S. Department of the Treasury daily par yield curve; NBER recession indicator (USREC) and effective fed funds (FEDFUNDS) via FRED.",
                 "note": "Last published observation of each month. Missing tenors (e.g. 30Y was not published Feb 2002–Feb 2006) are null, never filled. "
                         "'recession' is null for months FRED has not yet classified.",
                 "tenors": [label for _, label, _ in TENORS], "tenor_years": [years for _, _, years in TENORS]},
        "monthly": rows,
    }


# ---------------------------------------------------------------------------
# Funds
# ---------------------------------------------------------------------------

FUND_PLAIN = {
    "SHY": ("Short-term U.S. government bonds (1–3 years)", "The 'safe harbour': barely moves when interest rates change."),
    "IEF": ("Medium-term U.S. government bonds (7–10 years)", "The middle ground: moderate sensitivity to interest rates."),
    "TLT": ("Long-term U.S. government bonds (20+ years)", "The 'big swinger': gains most when rates fall, loses most when they rise."),
    "AGG": ("The whole U.S. investment-grade bond market", "The benchmark: what a typical passive bond investor holds."),
}


def build_funds(prices: pd.DataFrame, run: BacktestRun) -> dict:
    facts = json.loads((EXTERNAL / "ishares" / "fund_facts.json").read_text(encoding="utf-8"))["funds"]
    start, end = run.nav_base_date, run.net_daily_returns.index[-1]
    out = {}
    for ticker in [*TICKERS, BENCHMARK]:
        p = prices[ticker].loc[start:end]
        nav = p / p.iloc[0]
        r = p.pct_change().dropna()
        y21, y22 = p.loc[:"2021-12-31"].iloc[-1], p.loc[:"2022-12-31"].iloc[-1]
        out[ticker] = {
            "name": TICKER_NAMES[ticker], "plain_name": FUND_PLAIN[ticker][0], "plain_role": FUND_PLAIN[ticker][1],
            "facts": facts[ticker],
            "history": {"start_date": start.date().isoformat(), "end_date": end.date().isoformat(),
                        "cagr": annualized_return(nav), "annualized_volatility": annualized_volatility(r),
                        "max_drawdown": max_drawdown(nav), "return_2022": float(y22 / y21 - 1)},
        }
    return {"meta": {"note": "Fund facts are parsed from iShares product pages (dates per field). History uses adjusted close over the backtest window."},
            "funds": out}


# ---------------------------------------------------------------------------
# "Beat the model" game
# ---------------------------------------------------------------------------

def build_game(run: BacktestRun, prices: pd.DataFrame, returns: pd.DataFrame) -> dict:
    """One record per valid rebalance with only information known at the signal date.

    Clues: trend = sign of the model's own momentum signal; mood = realized
    volatility versus that asset's median realized volatility over all
    *earlier* signal dates (expanding, so no future information).
    Outcomes: buy-and-hold total return of each ETF over the holding period
    (effective date through the day before the next effective date), and the
    model's net return over the same days from the validated engine.
    """
    audit = run.rebalance_audit.reset_index(drop=True)
    signal_dates = pd.DatetimeIndex(audit["signal_date"])
    rvol_at_signals = run.realized_volatility.loc[signal_dates, TICKERS]
    prior_median = rvol_at_signals.expanding().median().shift(1)
    rows = []
    for i, event in audit.iterrows():
        signal_date, effective = pd.Timestamp(event["signal_date"]), pd.Timestamp(event["effective_date"])
        next_effective = pd.Timestamp(audit.loc[i + 1, "effective_date"]) if i + 1 < len(audit) else None
        days = returns.loc[effective:].index
        if next_effective is not None:
            days = days[days < next_effective]
        if len(days) == 0:
            continue
        hold = {t: float((1 + returns.loc[days, t]).prod() - 1) for t in [*TICKERS, BENCHMARK]}
        model = float((1 + run.net_daily_returns.loc[days]).prod() - 1)
        clues = {}
        for t in TICKERS:
            momentum = float(run.momentum.loc[signal_date, t])
            vol = float(run.realized_volatility.loc[signal_date, t])
            median = prior_median.loc[signal_date, t]
            clues[t] = {"momentum": momentum, "trend": "up" if momentum > 0 else "down",
                        "volatility": vol, "mood": None if pd.isna(median) else ("choppy" if vol > median else "calm")}
        rows.append({
            "signal_date": signal_date.date().isoformat(), "effective_date": effective.date().isoformat(),
            "holding_end_date": days[-1].date().isoformat(), "holding_days": int(len(days)),
            "clues": clues,
            "model_weights": {t: float(event[f"weight_{t}"]) for t in TICKERS},
            "returns": hold, "model_net_return": model,
            "complete": next_effective is not None,
        })
    return {
        "meta": {"note": build_game.__doc__.strip().replace("\n    ", " "),
                 "scoring_hint": "A player's period return is Σ weight × buy-and-hold ETF return. Compare with the same formula on model_weights "
                                 "(model_net_return additionally reflects daily target weights and transaction costs). "
                                 "The last row may be incomplete (complete=false)."},
        "rounds": rows,
    }


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def build_engine_data(prices: pd.DataFrame, run: BacktestRun) -> dict:
    """Inputs for the in-browser engine: full-precision cleaned prices and T-bill returns.

    Prices are the exact values in data/processed/prices_clean.csv (JSON keeps
    the shortest round-trip representation of each float). cash[i] is the T-bill
    return earned on dates[i] (null for the first date).
    """
    columns = [*TICKERS, BENCHMARK]
    if prices[columns].isna().any().any():
        raise ValueError("Engine prices must be complete")
    dates = prices.index
    cash = tbill_daily_returns(dates, load_fred("DTB3"))
    first = run.nav_base_date
    if cash.loc[dates > first].isna().any():
        raise ValueError("T-bill returns missing inside the evaluation window")
    return {
        "meta": {"note": build_engine_data.__doc__.strip().replace("\n    ", " "),
                 "tickers": columns, "defensive_asset": "SHY", "annualization_factor": ANNUALIZATION_FACTOR,
                 "baseline": {"momentum_window": 60, "volatility_window": 20, "transaction_cost_bps": 2.0}},
        "dates": [d.date().isoformat() for d in dates],
        "prices": {t: [float(v) for v in prices[t].to_numpy()] for t in columns},
        "cash": [None if pd.isna(v) else float(v) for v in cash.to_numpy()],
    }


def _write(name: str, content: dict) -> None:
    SITE_DIR.mkdir(parents=True, exist_ok=True)
    path = SITE_DIR / name
    path.write_text(json.dumps(content, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print(f"Wrote {path.relative_to(PROJECT_ROOT)} ({path.stat().st_size / 1024:.0f} KB)")


def build_all() -> dict:
    prices, returns = load_processed()
    run = run_backtest(prices, returns)
    daily, navs = build_universe(run, returns)
    cpi = cpi_monthly()
    treasury = pd.read_csv(EXTERNAL / "treasury" / "par_yield_all.csv", index_col=0, parse_dates=True).sort_index()
    meta = {"generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "first_return_date": run.first_investable_date.date().isoformat(),
            "end_date": navs.index[-1].date().isoformat()}
    metrics = {"meta": {**meta, "note": "sharpe_tbill uses daily excess returns over 3-month T-bills (DTB3, bond-equivalent). "
                                         "sharpe_rf0 repeats the baseline 0% convention. Real CAGR deflates month-end values by CPI-U."},
               **series_metrics(daily, navs, cpi), "calendar_years": calendar_year_returns(navs)}
    outputs = {
        "growth.json": build_growth(navs, cpi, meta),
        "metrics.json": metrics,
        "crises.json": build_crises(run, navs, treasury["10 Yr"]),
        "curve.json": build_curve(),
        "funds.json": build_funds(prices, run),
        "game.json": build_game(run, prices, returns),
        "engine.json": build_engine_data(prices, run),
    }
    for name, content in outputs.items():
        _write(name, content)
    return outputs


if __name__ == "__main__":
    build_all()
