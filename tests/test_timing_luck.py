"""Tests for the rebalance-day timing-luck study (analytics/timing_luck.py)."""

import json

import pandas as pd
import pytest

from analytics.config import PUBLIC_DATA_DIR
from analytics.timing_luck import max_supported_offset, offset_label


def load():
    return json.loads((PUBLIC_DATA_DIR / "site" / "timing.json").read_text())


def test_offset_labels():
    assert offset_label(0) == "Last trading day"
    assert offset_label(1) == "2nd-last trading day"
    assert offset_label(2) == "3rd-last trading day"
    assert offset_label(3) == "4th-last trading day"


def test_max_supported_offset_uses_shortest_complete_month():
    # February 2010 has 20 weekdays; the partial first month and the incomplete
    # final month are ignored.
    dates = pd.bdate_range("2010-01-20", "2010-04-07")
    assert max_supported_offset(dates) == 19


def test_published_timing_is_consistent():
    timing = load()
    variants = timing["variants"]
    assert [v["offset"] for v in variants] == timing["meta"]["offsets"]
    assert variants[0]["offset"] == 0
    for key, spread in timing["spread"].items():
        values = [v[key] for v in variants]
        assert spread["min"] == pytest.approx(min(values))
        assert spread["max"] == pytest.approx(max(values))
        assert spread["baseline"] == pytest.approx(variants[0][key])
        assert 1 <= spread["baseline_rank_from_best"] <= len(values)
    # Splitting money across all days cannot fall outside the range of its parts by much.
    cagr = [v["cagr"] for v in variants]
    assert min(cagr) - 1e-4 <= timing["blended"]["cagr"] <= max(cagr) + 1e-4
    last = timing["paths"][-1]["values"]
    for v, value in zip(variants, last):
        assert value == pytest.approx(v["final_value_of_10000"], abs=0.01)
    assert timing["paths"][0]["date"] == timing["meta"]["nav_base_date"]
