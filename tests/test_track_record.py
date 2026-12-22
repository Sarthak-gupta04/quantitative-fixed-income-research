"""Tests for the append-only live record since publication (analytics/track_record.py)."""

import json

import pandas as pd
import pytest

import analytics.track_record as tr
from analytics.config import PUBLIC_DATA_DIR

RECORD = json.loads((PUBLIC_DATA_DIR / "site" / "track_record.json").read_text())
REBALANCES = {r["signal_date"]: r for r in json.loads((PUBLIC_DATA_DIR / "rebalance_log.json").read_text())}


def test_record_starts_after_publication_and_has_no_gaps():
    assert RECORD["meta"]["repository_created"] == tr.REPOSITORY_CREATED
    assert pd.Timestamp(RECORD["meta"]["first_live_signal"]) >= pd.Timestamp(tr.REPOSITORY_CREATED)
    months = [pd.Period(r["month"]) for r in RECORD["months"]]
    assert months, "the record should hold at least one complete month"
    assert months[0] == pd.Period(tr.FIRST_LIVE_SIGNAL, "M") + 1
    assert all(b == a + 1 for a, b in zip(months, months[1:]))
    assert RECORD["months"][0]["signal_date"] == RECORD["meta"]["first_live_signal"]


def test_each_month_holds_what_the_rule_decided():
    for row in [*RECORD["months"], *([RECORD["month_to_date"]] if RECORD["month_to_date"] else [])]:
        logged = REBALANCES[row["signal_date"]]
        for t in ("SHY", "IEF", "TLT"):
            assert row["weights"][t] == pytest.approx(logged[f"weight_{t}"], abs=1e-6)
        assert pd.Timestamp(row["first_day"]) > pd.Timestamp(row["signal_date"])
        assert pd.Period(row["first_day"], "M") == pd.Period(row["month"])


def test_since_launch_compounds_the_complete_months_only():
    for key in tr.SERIES:
        value = 1.0
        for r in RECORD["months"]:
            value *= 1 + r[key]
        assert RECORD["since_launch"][key] == pytest.approx(value - 1, abs=1e-12)


@pytest.fixture(scope="module")
def recomputed():
    daily, audit, complete = tr.live_returns()
    return tr.month_rows(daily, audit, complete)


def test_recorded_months_still_match_the_data(recomputed):
    fresh, _ = recomputed
    by_month = {r["month"]: r for r in fresh}
    for old in RECORD["months"]:
        new = by_month[old["month"]]
        assert new["signal_date"] == old["signal_date"]
        for key in tr.SERIES:
            assert abs(new[key] - old[key]) <= tr.REVISION_TOLERANCE


def test_update_refuses_to_rewrite_history(tmp_path, monkeypatch):
    edited = json.loads(json.dumps(RECORD))
    edited["months"][0]["rule"] += 0.01  # a 1 percentage point revision
    path = tmp_path / "track_record.json"
    path.write_text(json.dumps(edited))
    monkeypatch.setattr(tr, "PATH", path)
    with pytest.raises(AssertionError, match="differ from the record"):
        tr.update()


def test_update_keeps_recorded_months_verbatim(tmp_path, monkeypatch):
    path = tmp_path / "track_record.json"
    path.write_text(json.dumps(RECORD))
    monkeypatch.setattr(tr, "PATH", path)
    out = tr.update()
    for old, new in zip(RECORD["months"], out["months"]):
        assert new == old
