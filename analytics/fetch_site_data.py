"""
analytics/fetch_site_data.py
============================
Download the external source data used by the redesigned website into
``data/external/`` and write a provenance manifest.

This script only *acquires* data. It does not change the baseline strategy,
its parameters, or any file in ``public/data/``.

Sources
-------
* Yahoo Finance (via yfinance): daily OHLC, Adj Close, volume, dividends for
  the strategy ETFs, the AGG benchmark and SPY (equity context only).
* FRED (St. Louis Fed): T-bill rates, Treasury constant-maturity yields,
  CPI, fed funds and NBER recession indicator.
* U.S. Treasury: daily par yield curve, all published tenors, by year.
* iShares: fund product pages (for duration / expense ratio / fund facts).

Usage:  python -m analytics.fetch_site_data
"""

from __future__ import annotations

import hashlib
import io
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "external"
UA = {"User-Agent": "Mozilla/5.0 (research data fetch)"}

ETFS = ["SHY", "IEF", "TLT", "AGG", "SPY"]
FRED_SERIES = {
    "DTB3": "3-Month Treasury Bill secondary market rate (discount basis, %)",
    "DGS3MO": "3-Month Treasury constant maturity (%)",
    "DGS1": "1-Year Treasury constant maturity (%)",
    "DGS2": "2-Year Treasury constant maturity (%)",
    "DGS3": "3-Year Treasury constant maturity (%); long-history bond returns",
    "DGS5": "5-Year Treasury constant maturity (%)",
    "DGS7": "7-Year Treasury constant maturity (%); long-history bond returns",
    "DGS10": "10-Year Treasury constant maturity (%)",
    "DGS20": "20-Year Treasury constant maturity (%); long-history bond returns (gap 1987-1993)",
    "DGS30": "30-Year Treasury constant maturity (%)",
    "T10Y2Y": "10-Year minus 2-Year Treasury spread (pp)",
    "FEDFUNDS": "Effective federal funds rate, monthly (%)",
    "CPIAUCSL": "CPI-U all items, seasonally adjusted, monthly (index)",
    "USREC": "NBER-based recession indicator, monthly (0/1)",
}
ISHARES_PAGES = {
    "SHY": "https://www.ishares.com/us/products/239452/ishares-13-year-treasury-bond-etf",
    "IEF": "https://www.ishares.com/us/products/239456/ishares-710-year-treasury-bond-etf",
    "TLT": "https://www.ishares.com/us/products/239454/ishares-20-year-treasury-bond-etf",
    "AGG": "https://www.ishares.com/us/products/239458/ishares-core-total-us-bond-market-etf",
}
TREASURY_URL = (
    "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
    "daily-treasury-rates.csv/{year}/all?type=daily_treasury_yield_curve"
    "&field_tdr_date_value={year}&page&_format=csv"
)

manifest: list[dict] = []


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def record(path: Path, source: str, url: str, note: str = "", df: pd.DataFrame | None = None) -> None:
    entry = {
        "file": str(path.relative_to(OUT)),
        "source": source,
        "url": url,
        "retrieved_at_utc": now(),
        "bytes": path.stat().st_size,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
    }
    if df is not None and len(df):
        entry["rows"] = int(len(df))
        entry["first_date"] = str(df.index.min())[:10] if isinstance(df.index, pd.DatetimeIndex) else None
        entry["last_date"] = str(df.index.max())[:10] if isinstance(df.index, pd.DatetimeIndex) else None
    if note:
        entry["note"] = note
    manifest.append(entry)
    print(f"  ✓ {entry['file']}  {entry.get('rows', '')} rows  {entry.get('first_date', '')}→{entry.get('last_date', '')}")


def get(url: str, tries: int = 4, timeout: int = 60) -> requests.Response:
    for attempt in range(tries):
        try:
            r = requests.get(url, headers=UA, timeout=timeout)
            r.raise_for_status()
            return r
        except Exception as exc:  # noqa: BLE001 - report and retry
            if attempt == tries - 1:
                raise
            print(f"    retry {attempt + 1} for {url[:70]}: {exc}")
            time.sleep(2 ** attempt * 2)
    raise RuntimeError("unreachable")


def fetch_yahoo() -> None:
    import yfinance as yf

    print("Yahoo Finance (yfinance)")
    folder = OUT / "yahoo"
    folder.mkdir(parents=True, exist_ok=True)
    for ticker in ETFS:
        df = yf.Ticker(ticker).history(period="max", interval="1d", auto_adjust=False, actions=True)
        if df.empty:
            raise RuntimeError(f"No Yahoo data for {ticker}")
        df.index = pd.to_datetime(df.index).tz_localize(None).normalize()
        df.index.name = "date"
        path = folder / f"{ticker}.csv"
        df.to_csv(path, float_format="%.10g")
        record(path, "Yahoo Finance via yfinance", f"https://finance.yahoo.com/quote/{ticker}/history",
               "Daily OHLC, Adj Close (total-return proxy), volume, dividends, splits; period=max, auto_adjust=False.", df)


def fetch_fred() -> None:
    print("FRED")
    folder = OUT / "fred"
    folder.mkdir(parents=True, exist_ok=True)
    for series, description in FRED_SERIES.items():
        url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}"
        text = get(url).text
        df = pd.read_csv(io.StringIO(text))
        df.columns = ["date", series]
        df["date"] = pd.to_datetime(df["date"])
        df[series] = pd.to_numeric(df[series], errors="coerce")  # "." marks missing
        df = df.set_index("date")
        path = folder / f"{series}.csv"
        path.write_text(text)
        record(path, "Federal Reserve Bank of St. Louis (FRED)", url, description, df)


def fetch_treasury() -> None:
    print("U.S. Treasury par yield curve")
    folder = OUT / "treasury"
    folder.mkdir(parents=True, exist_ok=True)
    frames = []
    for year in range(2002, datetime.now().year + 1):
        url = TREASURY_URL.format(year=year)
        text = get(url).text
        path = folder / f"par_yield_{year}.csv"
        path.write_text(text)
        df = pd.read_csv(io.StringIO(text), parse_dates=["Date"]).set_index("Date").sort_index()
        record(path, "U.S. Department of the Treasury", url, "Daily par yield curve rates, all published tenors.", df)
        frames.append(df)
        time.sleep(0.5)
    combined = pd.concat(frames).sort_index()
    combined.index.name = "date"
    path = folder / "par_yield_all.csv"
    combined.to_csv(path)
    record(path, "U.S. Department of the Treasury", "combined from yearly files above",
           "Concatenation of the yearly files; tenor columns vary by year (e.g. 4M added 2022).", combined)


def fetch_ishares() -> None:
    print("iShares product pages")
    folder = OUT / "ishares"
    folder.mkdir(parents=True, exist_ok=True)
    for ticker, url in ISHARES_PAGES.items():
        r = get(url)
        path = folder / f"{ticker}.html"
        path.write_bytes(r.content)
        record(path, "BlackRock iShares", url, "Product page snapshot (fund facts, duration, fees).")


FUND_FACT_LABELS = {
    "Effective Duration": "effective_duration_years",
    "Weighted Avg Maturity": "weighted_avg_maturity_years",
    "Average Yield to Maturity": "avg_yield_to_maturity_pct",
    "12m Trailing Yield": "trailing_12m_yield_pct",
    "Expense Ratio": "expense_ratio_pct",
    "Number of Holdings": "number_of_holdings",
}


def extract_fund_facts() -> None:
    """Parse dated fund facts from the saved iShares pages (no network)."""
    import re

    folder = OUT / "ishares"
    funds = {}
    for ticker in ISHARES_PAGES:
        text = re.sub(r"<[^>]+>", " ", (folder / f"{ticker}.html").read_text(encoding="utf-8", errors="ignore"))
        text = re.sub(r"\s+", " ", text)
        facts: dict[str, object] = {}
        for label, key in FUND_FACT_LABELS.items():
            m = re.search(re.escape(label) + r"\s+([-\d.,]+)\s*(?:yrs|%)?\s*(?:as of ([A-Za-z]{3} \d{1,2}, \d{4}))?", text)
            facts[key] = float(m.group(1).replace(",", "")) if m else None
            facts[f"{key}_as_of"] = m.group(2) if m and m.group(2) else None
        m = re.search(r"Fund Inception\s+([A-Za-z]{3} \d{1,2}, \d{4})", text)
        facts["inception"] = m.group(1) if m else None
        funds[ticker] = facts
    path = folder / "fund_facts.json"
    path.write_text(json.dumps({"source": "Parsed from the iShares product-page snapshots in this folder.", "funds": funds}, indent=2))
    record(path, "BlackRock iShares (parsed)", "derived from ishares/*.html", "Dated fund facts; expense ratio is undated on the page.")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    started = now()
    failures = {}
    for step in (fetch_yahoo, fetch_fred, fetch_treasury, fetch_ishares, extract_fund_facts):
        try:
            step()
        except Exception as exc:  # noqa: BLE001 - keep other sources
            failures[step.__name__] = repr(exc)
            print(f"  ✗ {step.__name__} failed: {exc}")
    (OUT / "manifest.json").write_text(json.dumps(
        {"started_at_utc": started, "finished_at_utc": now(), "failures": failures, "files": manifest}, indent=2))
    print(f"\n{len(manifest)} files written; failures: {failures or 'none'}")


if __name__ == "__main__":
    main()
