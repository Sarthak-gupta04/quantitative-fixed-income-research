"""
analytics/long_history.py
=========================
"Would it have survived the 1970s?"  Runs the unchanged rule on Treasury
returns rebuilt from yields (analytics/bond_proxies.py) from 1962 to today.

1962-2003 is the new evidence: the funds did not exist, the rule was designed
on 2004-2026 data, and nothing about the rule changes here.  2004-2026 is
rebuilt the same way so it can be checked against the real backtest.

Also computed here, because they need the same yields:

* Interest-rate sensitivity (modified duration) of the rule's holdings over
  time, from the stand-ins' durations and the rule's daily weights, for the
  rebuilt history and for the real 2004-2026 backtest.
* Break-even trading cost: the cost per unit traded at which the rule's
  advantage over short bonds, or over its own average fixed mix, disappears.

Run after the baseline pipeline:  python -m analytics.long_history
"""

from __future__ import annotations

import json
import logging
import math
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from analytics.alternatives import (
    BOOTSTRAP_MEAN_BLOCK,
    BOOTSTRAP_RESAMPLES,
    BOOTSTRAP_SEED,
    constant_targets,
    difference_stats,
    monthly_rule_returns,
    stationary_bootstrap_indices,
)
from analytics.backtest import BacktestRun, run_backtest
from analytics.bond_proxies import EXPENSE_RATIO, PROXY_MATURITY_YEARS, build_proxies, modified_duration
from analytics.config import ANNUALIZATION_FACTOR, DEFAULT_STRATEGY_PARAMETERS, TICKERS
from analytics.metrics import annualized_return, annualized_volatility, max_drawdown
from analytics.signals import load_processed
from analytics.site_data import (
    SITE_DIR,
    START_DOLLARS,
    cpi_monthly,
    excess_sharpe,
    load_external_close,
    load_fred,
    nav_from,
    real_cagr,
    tbill_daily_returns,
)

log = logging.getLogger(__name__)

ORIGINAL_START = pd.Timestamp("2004-01-01")
SERIES = {
    "strategy": "The rule",
    "shy": "Short bonds (1-3 yr)",
    "ief": "Medium bonds (7-10 yr)",
    "tlt": "Long bonds (20+ yr)",
    "static_mix": "Fixed mix (rule's average, hindsight)",
    "cash": "Cash (3-month T-bills)",
}
# Stress windows: the 10-year yield's rise from its low to its high inside each
# search window.  Dates are found from the data, not picked by hand.
STRESS_SEARCH = [
    ("1968", "1968-70: inflation takes hold", "1967-01-01", "1970-12-31"),
    ("volcker", "1979-81: the Volcker shock", "1979-01-01", "1981-12-31"),
    ("1987", "1987: rates jump before the crash", "1986-06-01", "1987-12-31"),
    ("1994", "1994: the bond massacre", "1993-06-01", "1994-12-31"),
    ("2013", "2013: the taper tantrum", "2013-01-01", "2013-12-31"),
    ("2022", "2020-23: the fastest rise in decades", "2020-06-01", "2023-12-31"),
]


# ---------------------------------------------------------------------------
# Runs
# ---------------------------------------------------------------------------

def proxy_run() -> tuple[BacktestRun, pd.DataFrame, pd.DataFrame]:
    """The baseline engine on the stand-ins.  AGG is not needed and is set to the
    7-10 yr stand-in only because the engine expects a benchmark column."""
    index, returns, yields = build_proxies()
    prices = index.assign(AGG=index["IEF"])
    rets = returns.assign(AGG=returns["IEF"])
    return run_backtest(prices, rets), rets, yields


def comparator_returns(run: BacktestRun, returns: pd.DataFrame, tc_rate: float) -> tuple[pd.DataFrame, dict]:
    dates = run.net_daily_returns.index
    average = run.evaluation_weights[TICKERS].mean()
    average = average / average.sum()
    with_base = pd.DatetimeIndex([run.nav_base_date, *dates])
    cash = tbill_daily_returns(with_base, load_fred("DTB3")).iloc[1:]
    daily = pd.DataFrame({
        "strategy": run.net_daily_returns,
        "shy": monthly_rule_returns(run, returns, constant_targets(run, {"SHY": 1.0, "IEF": 0.0, "TLT": 0.0}), tc_rate),
        "ief": returns["IEF"].loc[dates],
        "tlt": returns["TLT"].loc[dates],
        "static_mix": monthly_rule_returns(run, returns, constant_targets(run, average.to_dict()), tc_rate),
        "cash": cash,
    })
    if daily.isna().any().any():
        raise ValueError("Long-history comparator returns contain gaps")
    return daily, {t: float(average[t]) for t in TICKERS}


# ---------------------------------------------------------------------------
# Summaries
# ---------------------------------------------------------------------------

def period_metrics(daily: pd.DataFrame, cpi: pd.Series, start: pd.Timestamp | None, end: pd.Timestamp | None) -> dict:
    window = daily.loc[start:end]
    base = daily.index[daily.index.get_loc(window.index[0]) - 1] if window.index[0] != daily.index[0] else window.index[0]
    out = {}
    for key in SERIES:
        nav = nav_from(window[key], base)
        years = window[key].groupby(window.index.year).apply(lambda r: float((1 + r).prod() - 1))
        full_years = years[[y for y in years.index if (window.index.year == y).sum() > 200]]
        out[key] = {
            "cagr": annualized_return(nav),
            "annualized_volatility": annualized_volatility(window[key]),
            "max_drawdown": max_drawdown(nav),
            "sharpe_tbill": None if key == "cash" else excess_sharpe(window[key], window["cash"]),
            "real_cagr": real_cagr(nav, cpi)["real_cagr"],
            "final_value_of_10000": float(nav.iloc[-1] * START_DOLLARS),
            "worst_year": {"year": int(full_years.idxmin()), "return": float(full_years.min())},
            "losing_years": int((full_years < 0).sum()),
            "years": int(len(full_years)),
        }
    return {"start": window.index[0].date().isoformat(), "end": window.index[-1].date().isoformat(), "series": out}


def stress_windows(ten_year: pd.Series, daily: pd.DataFrame) -> list[dict]:
    navs = (1 + daily).cumprod()
    out = []
    for key, label, lo, hi in STRESS_SEARCH:
        span = ten_year.loc[lo:hi].dropna()
        peak = span.idxmax()
        trough = span.loc[:peak].idxmin()
        start = navs.index[navs.index.searchsorted(trough, side="right") - 1]
        end = navs.index[navs.index.searchsorted(peak, side="right") - 1]
        out.append({
            "id": key, "label": label,
            "start": trough.date().isoformat(), "end": peak.date().isoformat(),
            "yield_from": float(span.loc[trough]), "yield_to": float(span.loc[peak]),
            "returns": {k: float(navs[k].loc[end] / navs[k].loc[start] - 1) for k in SERIES},
        })
    return out


def rate_eras(ten_year: pd.Series, daily: pd.DataFrame, cpi: pd.Series) -> list[dict]:
    """Rising (1962 to the 1981 peak), falling (to the 2020 low), rising again."""
    y = ten_year.dropna()
    peak = y.loc[:"1985-12-31"].idxmax()
    low = y.loc[peak:"2021-12-31"].idxmin()
    bounds = [(daily.index[0], peak, "rising", "Rates rising"), (peak, low, "falling", "Rates falling"),
              (low, daily.index[-1], "rising_again", "Rates rising again")]
    eras = []
    for start, end, key, label in bounds:
        m = period_metrics(daily, cpi, start + pd.Timedelta(days=1) if key != "rising" else None, end)
        eras.append({
            "id": key, "label": label, "start": m["start"], "end": m["end"],
            "yield_from": float(y.loc[:m["start"]].iloc[-1]), "yield_to": float(y.loc[:m["end"]].iloc[-1]),
            "series": {k: {f: v[f] for f in ("cagr", "max_drawdown", "real_cagr")} for k, v in m["series"].items()},
        })
    return eras


def calendar_years(daily: pd.DataFrame, ten_year: pd.Series) -> list[dict]:
    rows = []
    for year, block in daily.groupby(daily.index.year):
        if len(block) < 200:
            continue
        y = ten_year.loc[str(year)].dropna()
        prev = ten_year.loc[:f"{year - 1}-12-31"].dropna()
        start_yield = float(prev.iloc[-1]) if len(prev) else float(y.iloc[0])
        rows.append({"year": int(year), **{k: round(float((1 + block[k]).prod() - 1), 6) for k in ("strategy", "shy", "ief", "tlt")},
                     "yield_change": round(float(y.iloc[-1]) - start_yield, 4)})
    return rows


def monthly_growth(daily: pd.DataFrame, base: pd.Timestamp, ten_year: pd.Series, duration: pd.Series) -> list[dict]:
    navs = pd.DataFrame({k: nav_from(daily[k], base) for k in ("strategy", "shy", "ief", "tlt")})
    month_end = navs.groupby(navs.index.to_period("M")).tail(1)
    if month_end.index[0] != navs.index[0]:
        month_end = pd.concat([navs.iloc[[0]], month_end])
    y = ten_year.reindex(month_end.index, method="ffill")
    d = duration.groupby(duration.index.to_period("M")).mean()
    out = []
    for date, row in month_end.iterrows():
        dur = d.get(date.to_period("M"))
        out.append({"date": date.date().isoformat(), **{k: round(float(v * START_DOLLARS), 2) for k, v in row.items()},
                    "y10": round(float(y.loc[date]), 3),
                    "duration": None if dur is None or not np.isfinite(dur) else round(float(dur), 3)})
    return out


# ---------------------------------------------------------------------------
# Duration and break-even cost
# ---------------------------------------------------------------------------

def proxy_durations(yields: pd.DataFrame) -> pd.DataFrame:
    return pd.DataFrame({t: modified_duration(yields[t].to_numpy(), m) for t, m in PROXY_MATURITY_YEARS.items()},
                        index=yields.index)


def portfolio_duration(weights: pd.DataFrame, durations: pd.DataFrame) -> pd.Series:
    d = durations.reindex(weights.index, method="ffill")
    return (weights[TICKERS] * d[TICKERS]).sum(axis=1)


def duration_summary(rule: pd.Series, durations: pd.DataFrame, ten_year: pd.Series) -> dict:
    monthly = rule.groupby(rule.index.to_period("M")).mean()
    y = ten_year.dropna()
    change = y.groupby(y.index.to_period("M")).last().diff(12)
    joined = pd.DataFrame({"duration": monthly, "change_next_12m": change.shift(-12)}).dropna()
    d = durations.reindex(rule.index, method="ffill")
    return {
        "average": float(rule.mean()), "min": float(rule.min()), "max": float(rule.max()),
        "share_of_days_at_short_only": float((rule <= d["SHY"] + 1e-9).mean()),
        "fund_average": {t: float(d[t].mean()) for t in TICKERS},
        "corr_with_next_12m_yield_change": float(joined["duration"].corr(joined["change_next_12m"])),
    }


def break_even_cost(run: BacktestRun, comparator_gross: pd.Series, comparator_notional: pd.Series) -> float | None:
    """Cost per unit traded at which the rule's CAGR equals the comparator's
    (both pay the same rate).  None if the rule is behind even at zero cost."""
    rule_gross = run.gross_daily_returns
    rule_notional = run.trading_notional.reindex(rule_gross.index).fillna(0.0)
    comp_notional = comparator_notional.reindex(rule_gross.index).fillna(0.0)

    def gap(rate: float) -> float:
        a = np.log1p(rule_gross - rule_notional * rate).sum()
        b = np.log1p(comparator_gross - comp_notional * rate).sum()
        return float(a - b)

    if gap(0.0) <= 0:
        return None
    lo, hi = 0.0, 0.05
    if gap(hi) > 0:
        return hi
    for _ in range(80):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if gap(mid) > 0 else (lo, mid)
    return (lo + hi) / 2


def comparator_gross_and_notional(run: BacktestRun, returns: pd.DataFrame, weights: dict[str, float]) -> tuple[pd.Series, pd.Series]:
    from analytics.backtest import build_active_weights, compute_trading_notional
    from analytics.signals import get_rebalance_dates
    targets = constant_targets(run, weights)
    active = build_active_weights(targets, get_rebalance_dates(returns.index), returns.index)
    dates = run.gross_daily_returns.index
    gross = (active.loc[dates, TICKERS] * returns.loc[dates, TICKERS]).sum(axis=1)
    notional = compute_trading_notional(active).loc[dates]
    return gross, notional


def costs_block(run: BacktestRun, returns: pd.DataFrame) -> dict:
    average = run.evaluation_weights[TICKERS].mean()
    average = (average / average.sum()).to_dict()
    years = len(run.gross_daily_returns) / ANNUALIZATION_FACTOR
    out = {"one_way_turnover_per_year": float(run.trading_notional.sum() / years),
           "assumed_cost_bps": DEFAULT_STRATEGY_PARAMETERS.transaction_cost_rate * 10_000}
    for key, weights in (("shy", {"SHY": 1.0, "IEF": 0.0, "TLT": 0.0}), ("static_mix", average)):
        gross, notional = comparator_gross_and_notional(run, returns, weights)
        be = break_even_cost(run, gross, notional)
        out[f"break_even_bps_vs_{key}"] = None if be is None else round(be * 10_000, 2)
    return out


# ---------------------------------------------------------------------------
# Validation against the real funds and the real backtest
# ---------------------------------------------------------------------------

def validation(proxy_returns: pd.DataFrame, run: BacktestRun, real: BacktestRun) -> dict:
    funds = {}
    for t in TICKERS:
        etf = load_external_close(t)
        common = etf.index.intersection(proxy_returns.index)
        common = common[common >= real.first_investable_date]
        e = etf.reindex(common)
        p = (1 + proxy_returns[t].reindex(common)).cumprod()
        em = e.resample("ME").last().pct_change().dropna()
        pm = p.resample("ME").last().pct_change().dropna()
        years = (common[-1] - common[0]).days / 365.25
        funds[t] = {
            "monthly_correlation": float(em.corr(pm)),
            "tracking_error": float((em - pm).std() * math.sqrt(12)),
            "cagr_fund": float((e.iloc[-1] / e.iloc[0]) ** (1 / years) - 1),
            "cagr_standin": float((p.iloc[-1] / p.iloc[0]) ** (1 / years) - 1),
        }
    end = real.net_daily_returns.index[-1]
    window = run.net_daily_returns.loc[real.first_investable_date:end]
    nav = nav_from(window, real.nav_base_date)
    pm = nav.resample("ME").last().pct_change().dropna()
    rm = real.net_nav.resample("ME").last().pct_change().dropna()
    def defensive(r: BacktestRun) -> pd.Series:
        a = r.rebalance_audit.set_index("signal_date")
        return (a["target_weight_IEF"] + a["target_weight_TLT"]) < 1e-12
    dp, dr = defensive(run), defensive(real)
    common = dp.index.intersection(dr.index)
    return {
        "funds": funds,
        "rule": {
            "start": real.first_investable_date.date().isoformat(), "end": end.date().isoformat(),
            "cagr_real": annualized_return(real.net_nav), "cagr_standin": annualized_return(nav),
            "max_drawdown_real": max_drawdown(real.net_nav), "max_drawdown_standin": max_drawdown(nav),
            "monthly_correlation": float(pm.corr(rm.reindex(pm.index))),
            "same_defensive_call_share": float((dp.loc[common] == dr.loc[common]).mean()),
            "months_compared": int(len(common)),
        },
    }


# ---------------------------------------------------------------------------
# Assembly
# ---------------------------------------------------------------------------

def build_long_history() -> dict:
    logging.disable(logging.INFO)
    run, returns, yields = proxy_run()
    prices, real_returns = load_processed()
    real = run_backtest(prices, real_returns)
    logging.disable(logging.NOTSET)
    tc_rate = DEFAULT_STRATEGY_PARAMETERS.transaction_cost_rate
    daily, mix = comparator_returns(run, returns, tc_rate)
    cpi = cpi_monthly()
    ten_year = load_fred("DGS10")

    before_end = ORIGINAL_START - pd.Timedelta(days=1)
    before = daily.loc[:before_end]
    rng = np.random.default_rng(BOOTSTRAP_SEED)
    indices = stationary_bootstrap_indices(len(before), BOOTSTRAP_RESAMPLES, BOOTSTRAP_MEAN_BLOCK, rng)
    before_navs = pd.DataFrame({k: nav_from(before[k], run.nav_base_date) for k in SERIES})
    versus = {k: difference_stats(before["strategy"], before[k], before_navs, k, indices)
              for k in ("shy", "ief", "tlt", "static_mix")}

    durations = proxy_durations(yields)
    rule_duration = portfolio_duration(run.evaluation_weights, durations)
    real_duration = portfolio_duration(real.evaluation_weights, durations)

    # Costs: the long run (before 2004 only) and the real 2004-2026 backtest.
    before_run = _slice_run(run, before_end)
    return {
        "meta": {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "first_return_date": run.first_investable_date.date().isoformat(),
            "nav_base_date": run.nav_base_date.date().isoformat(),
            "end_date": daily.index[-1].date().isoformat(),
            "original_start": ORIGINAL_START.date().isoformat(),
            "maturities_years": PROXY_MATURITY_YEARS,
            "expense_ratio": EXPENSE_RATIO,
            "transaction_cost_bps": tc_rate * 10_000,
            "static_mix_weights": mix,
            "labels": SERIES,
            "bootstrap": {"method": "stationary block bootstrap (Politis & Romano 1994)", "resamples": BOOTSTRAP_RESAMPLES,
                          "mean_block_length_days": BOOTSTRAP_MEAN_BLOCK, "seed": BOOTSTRAP_SEED},
            "method": "Constant-maturity par Treasuries rebuilt daily from Federal Reserve yields (FRED H.15), "
                      "with roll-down and a 0.15% a year fee; the unchanged rule, lag and 2 bp cost.",
        },
        "validation": validation(returns, run, real),
        "periods": {
            "before": period_metrics(daily, cpi, None, before_end),
            "original": period_metrics(daily, cpi, ORIGINAL_START, None),
            "all": period_metrics(daily, cpi, None, None),
        },
        "versus_before": versus,
        "eras": rate_eras(ten_year, daily, cpi),
        "stress": stress_windows(ten_year, daily),
        "years": calendar_years(daily, ten_year),
        "growth": monthly_growth(daily, run.nav_base_date, ten_year, rule_duration),
        "duration": {
            "long": duration_summary(rule_duration, durations, ten_year),
            "real": duration_summary(real_duration, durations, ten_year),
            "real_monthly": [{"date": str(p), "rule": round(float(v), 3)} for p, v in
                             real_duration.groupby(real_duration.index.to_period("M")).mean().items()],
        },
        "costs": {
            "before": costs_block(before_run, returns),
            "real": costs_block(real, real_returns),
        },
    }


def _slice_run(run: BacktestRun, end: pd.Timestamp) -> BacktestRun:
    """The same run cut at ``end`` (used for the pre-2004 cost figures)."""
    from dataclasses import replace
    return replace(
        run,
        gross_daily_returns=run.gross_daily_returns.loc[:end],
        net_daily_returns=run.net_daily_returns.loc[:end],
        trading_notional=run.trading_notional.loc[:end],
        evaluation_weights=run.evaluation_weights.loc[:end],
    )


def main() -> None:
    out = build_long_history()
    SITE_DIR.mkdir(parents=True, exist_ok=True)
    path = SITE_DIR / "long_history.json"
    path.write_text(json.dumps(out, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print(f"Wrote {path} ({path.stat().st_size / 1024:.0f} KB)")
    v = out["validation"]
    for t, f in v["funds"].items():
        print(f"  {t}: corr {f['monthly_correlation']:.4f}  TE {f['tracking_error']:.2%}  CAGR fund {f['cagr_fund']:.2%} stand-in {f['cagr_standin']:.2%}")
    r = v["rule"]
    print(f"  rule 2004-26: CAGR real {r['cagr_real']:.2%} stand-in {r['cagr_standin']:.2%}; MDD {r['max_drawdown_real']:.2%} / {r['max_drawdown_standin']:.2%}; "
          f"corr {r['monthly_correlation']:.4f}; same defensive call {r['same_defensive_call_share']:.0%}")
    for name, p in out["periods"].items():
        print(f"{name} {p['start']} → {p['end']}")
        for k, s in p["series"].items():
            print(f"  {k:11s} CAGR {s['cagr']:.2%} vol {s['annualized_volatility']:.2%} MDD {s['max_drawdown']:.2%} "
                  f"real {s['real_cagr']:+.2%} worst {s['worst_year']['year']} {s['worst_year']['return']:+.1%} losing {s['losing_years']}/{s['years']}")
    for k, s in out["versus_before"].items():
        ci = s["bootstrap"]["cagr_difference_ci95"]
        print(f"vs {k}: dCAGR {s['cagr_difference']:+.2%} CI [{ci[0]:+.2%}, {ci[1]:+.2%}] P(IR>0) {s['probability_information_ratio_above_zero']:.2f} 3y ahead {s['rolling_3y']['share_strategy_ahead']:.0%}")
    for e in out["eras"]:
        print(f"era {e['label']} {e['start']}→{e['end']} y {e['yield_from']:.2f}→{e['yield_to']:.2f}: " +
              ", ".join(f"{k} {s['cagr']:.2%}/{s['max_drawdown']:.1%}" for k, s in e["series"].items()))
    for s in out["stress"]:
        print(f"stress {s['label']} {s['start']}→{s['end']} {s['yield_from']:.2f}→{s['yield_to']:.2f}: " +
              ", ".join(f"{k} {v:+.1%}" for k, v in s["returns"].items()))
    print("duration", json.dumps({k: v for k, v in out["duration"].items() if k != "real_monthly"}))
    print("costs", json.dumps(out["costs"]))


if __name__ == "__main__":
    main()
