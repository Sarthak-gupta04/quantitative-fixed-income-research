"""
analytics/track_record.py
=========================
The rule's live record: every complete month since it was published.

The repository was created on 27 September 2026 with the rule's settings
(60-day trend, 20-day volatility, 2 bp costs) in its first commit, so the
first decision the rule could not have been tuned to is the month-end signal
of 30 September 2026. Every month after that is out of sample in the only
sense that cannot be argued with: it had not happened yet.

The record is append-only. Months already in ``public/data/site/
track_record.json`` are never rewritten; each run only adds months that have
completed since. Data vendors revise adjusted prices slightly over time, so
each run also recomputes the recorded months and fails loudly if any differs
from what was published by more than ``REVISION_TOLERANCE`` (a data error to
look at, not something to overwrite quietly).

Run after the baseline pipeline:  python -m analytics.track_record
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone

import pandas as pd

from analytics.backtest import run_backtest
from analytics.config import TICKERS
from analytics.signals import is_complete_final_month, load_processed
from analytics.site_data import SITE_DIR, load_fred, tbill_daily_returns

PATH = SITE_DIR / "track_record.json"
REPOSITORY_CREATED = "2026-09-27"          # GitHub created_at, first commit with the 60/20 settings
FIRST_LIVE_SIGNAL = pd.Timestamp("2026-09-30")
REVISION_TOLERANCE = 0.0005                # 5 bp on a monthly return
SERIES = {"rule": "The rule", "shy": "Short bonds (SHY)", "agg": "Bond market (AGG)", "cash": "Cash (T-bills)"}


def live_returns() -> tuple[pd.DataFrame, pd.DataFrame, bool]:
    """Daily returns after the first live signal, and the rule's month-end decisions."""
    logging.disable(logging.INFO)
    prices, returns = load_processed()
    run = run_backtest(prices, returns)
    logging.disable(logging.NOTSET)
    after = run.net_daily_returns.index > FIRST_LIVE_SIGNAL
    dates = run.net_daily_returns.index[after]
    cash = tbill_daily_returns(pd.DatetimeIndex([FIRST_LIVE_SIGNAL, *dates]), load_fred("DTB3")).iloc[1:]
    daily = pd.DataFrame({
        "rule": run.net_daily_returns.loc[dates],
        "shy": returns["SHY"].loc[dates],
        "agg": returns["AGG"].loc[dates],
        "cash": cash,
    })
    audit = run.rebalance_audit.set_index("signal_date")
    return daily, audit, is_complete_final_month(returns.index)


def month_rows(daily: pd.DataFrame, audit: pd.DataFrame, complete_last: bool) -> tuple[list[dict], dict | None]:
    rows, partial = [], None
    months = daily.index.to_period("M").unique()
    for k, month in enumerate(months):
        part = daily[daily.index.to_period("M") == month]
        signal = audit.index[audit.index < part.index[0]].max()
        row = {
            "month": str(month),
            "signal_date": signal.date().isoformat(),
            "weights": {t: round(float(audit.loc[signal, f"weight_{t}"]), 6) for t in TICKERS},
            "first_day": part.index[0].date().isoformat(),
            "last_day": part.index[-1].date().isoformat(),
            "trading_days": int(len(part)),
            **{key: round(float((1 + part[key]).prod() - 1), 8) for key in SERIES},
        }
        if k == len(months) - 1 and not complete_last:
            partial = row
        else:
            rows.append(row)
    return rows, partial


def update() -> dict:
    daily, audit, complete_last = live_returns()
    fresh, partial = month_rows(daily, audit, complete_last)
    recorded: list[dict] = json.loads(PATH.read_text())["months"] if PATH.exists() else []
    by_month = {r["month"]: r for r in fresh}
    for old in recorded:
        new = by_month.get(old["month"])
        if new is None:
            raise AssertionError(f"Recorded month {old['month']} is missing from the current data")
        drift = max(abs(old[k] - new[k]) for k in SERIES)
        if drift > REVISION_TOLERANCE:
            raise AssertionError(f"{old['month']}: recomputed returns differ from the record by {drift:.4%}; check the data")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    known = {r["month"] for r in recorded}
    months = recorded + [{**r, "recorded_at_utc": now} for r in fresh if r["month"] not in known]
    months.sort(key=lambda r: r["month"])

    def total(key: str) -> float:
        value = 1.0
        for r in months:
            value *= 1 + r[key]
        return value - 1

    return {
        "meta": {
            "repository_created": REPOSITORY_CREATED,
            "first_live_signal": FIRST_LIVE_SIGNAL.date().isoformat(),
            "updated_at_utc": now,
            "data_through": daily.index[-1].date().isoformat() if len(daily) else FIRST_LIVE_SIGNAL.date().isoformat(),
            "labels": SERIES,
            "revision_tolerance": REVISION_TOLERANCE,
            "note": "Append-only. Each complete month since the rule was published is added once and never rewritten. "
                    "Returns are total returns; the rule is net of its 2 bp trading cost.",
        },
        "months": months,
        "since_launch": {key: total(key) for key in SERIES} if months else None,
        "month_to_date": partial,
    }


def main() -> None:
    out = update()
    PATH.write_text(json.dumps(out, indent=1, allow_nan=False), encoding="utf-8")
    print(f"Wrote {PATH}: {len(out['months'])} complete months since {out['meta']['first_live_signal']}")
    for r in out["months"]:
        print(f"  {r['month']}: rule {r['rule']:+.2%}  SHY {r['shy']:+.2%}  AGG {r['agg']:+.2%}  cash {r['cash']:+.2%}")
    if out["month_to_date"]:
        r = out["month_to_date"]
        print(f"  {r['month']} so far ({r['trading_days']} days): rule {r['rule']:+.2%}")


if __name__ == "__main__":
    main()
