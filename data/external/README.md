# External source data (website redesign)

Downloaded by `python -m analytics.fetch_site_data`. Every file's source URL,
retrieval time, size, SHA-256 hash, row count and date range is recorded in
`manifest.json`. This data does **not** change the baseline strategy or any
file in `public/data/`.

| Folder | Source | Contents |
|---|---|---|
| `yahoo/` | Yahoo Finance via yfinance | Daily OHLC, Adj Close, volume, dividends for SHY, IEF, TLT, AGG (strategy + benchmark) and SPY (equity context only), full history |
| `fred/` | FRED, St. Louis Fed | DTB3 & DGS3MO (T-bill, for a real risk-free rate), DGS1/2/3/5/7/10/20/30 (3, 7 and 20 years added for the 1962-2003 rebuilt history), T10Y2Y, FEDFUNDS, CPIAUCSL (inflation), USREC (recessions) |
| `treasury/` | U.S. Department of the Treasury | Daily par yield curve, all tenors 1M–30Y, 2002 → latest (yearly files + `par_yield_all.csv`) |
| `ishares/` | BlackRock iShares product pages | `fund_facts.json`: effective duration, maturity, yield, expense ratio, holdings, inception (HTML snapshots are git-ignored; hashes in the manifest) |

## Validation (2026-12-07)

- Fresh Yahoo Adj Close, cut to 2003-10-01 → 2026-09-25 and run through the
  unchanged baseline pipeline, reproduces every headline statistic in
  `public/data/summary_stats.json` exactly (cumulative return, CAGR,
  volatility, Sharpe, max drawdown for strategy and AGG).
- FRED DGS2/DGS10/DGS30/DGS3MO equal the Treasury par yields on all common
  dates (max difference 0.000 pp); the saved `yield_curve.json` latest point
  matches the fresh Treasury file.
- Prices: no missing, non-positive or duplicated values; longest calendar gap
  5 days (7 for SPY); no daily move above 10% in the bond ETFs.
- Stooq was tried as an independent price source but serves a bot-check page
  to automated clients, so it is not used.

Yahoo data can be revised over time; treat these files as a dated snapshot.
