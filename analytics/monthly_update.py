"""
analytics/monthly_update.py
===========================
The monthly refresh behind the live track record.

1. Download fresh source data (Yahoo, FRED, Treasury, iShares) into the
   committed snapshot in data/external/.
2. Pin the data window to the end of the last complete month, so every
   published figure reproduces from the committed snapshot alone.
3. Rerun the whole pipeline and every site analysis, and append the newly
   completed month(s) to the live record.

The scheduled workflow (.github/workflows/monthly-update.yml) then runs the
test suite and the site build, and commits only if both pass. The tests
include every data-dependent sentence on the site, so a month that would make
any of them false stops the update for a person to look at.

Run:  python -m analytics.monthly_update            (today's date decides the month)
      python -m analytics.monthly_update --skip-fetch   (reuse data/external as is)
"""

from __future__ import annotations

import re
import subprocess
import sys
from datetime import date

import pandas as pd

from analytics.config import PROJECT_ROOT

CONFIG = PROJECT_ROOT / "analytics" / "config.py"
STEPS = [
    ["run_pipeline.py"],
    ["-m", "analytics.research_outputs"],
    ["-m", "analytics.site_data"],
    ["-m", "analytics.robustness"],
    ["-m", "analytics.alternatives"],
    ["-m", "analytics.timing_luck"],
    ["-m", "analytics.long_history"],
    ["-m", "analytics.settings_map"],
    ["-m", "analytics.carry"],
    ["-m", "analytics.track_record"],
]


def last_complete_month_end(today: date) -> pd.Timestamp:
    """The last trading day (per the fresh SHY prices) before the first of this month."""
    shy = pd.read_csv(PROJECT_ROOT / "data" / "external" / "yahoo" / "SHY.csv", parse_dates=["date"], index_col="date")
    first_of_month = pd.Timestamp(today.replace(day=1))
    days = shy.index[shy.index < first_of_month]
    if not len(days):
        raise RuntimeError("No prices before this month")
    return days[-1]


def pin_end(last_day: pd.Timestamp) -> bool:
    """Set DESIRED_END (exclusive) to the day after ``last_day``. Returns True if it changed."""
    text = CONFIG.read_text()
    exclusive = (last_day + pd.Timedelta(days=1)).date().isoformat()
    line = f'DESIRED_END = "{exclusive}"  # last included trading day: {last_day.date().isoformat()}'
    new = re.sub(r'^DESIRED_END = .*$', line, text, count=1, flags=re.M)
    if new == text:
        return False
    CONFIG.write_text(new)
    return True


def run(args: list[str]) -> None:
    print(f"\n$ python {' '.join(args)}", flush=True)
    subprocess.run([sys.executable, *args], cwd=PROJECT_ROOT, check=True)


def main() -> None:
    if "--skip-fetch" not in sys.argv[1:]:
        run(["-m", "analytics.fetch_site_data"])
    last_day = last_complete_month_end(date.today())
    changed = pin_end(last_day)
    print(f"Data window ends {last_day.date()} ({'updated' if changed else 'unchanged'})")
    for step in STEPS:
        run(step)


if __name__ == "__main__":
    main()
