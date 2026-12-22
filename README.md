# Bond rule, tested

**Live site: [quantitative-fixed-income-research.vercel.app](https://quantitative-fixed-income-research.vercel.app)**
 · [Technical report](https://quantitative-fixed-income-research.vercel.app/technical)
 · [Appendix: research dashboard](https://quantitative-fixed-income-research.vercel.app/technical/appendix)

[![The story page](docs/images/story.jpg)](https://quantitative-fixed-income-research.vercel.app)

An independent research project on one simple rule for U.S. Treasury funds. The rule is tested
against simpler alternatives, against luck and on 1962–2003 history it never saw. It also has a live
record that grows by one month at a time. The site has two levels:

- **[The story](https://quantitative-fixed-income-research.vercel.app)** (`/`): plain English, about 1,800 words, with interactive charts, a game and a lab that reruns the backtest in your browser.
- **[The technical report](https://quantitative-fixed-income-research.vercel.app/technical)** (`/technical`): exact figures, formulas, bootstrap intervals, Deflated Sharpe, CSCV overfitting, timing luck, the settings map, carry and duration tests, and every table.

Built by Sarthak Gupta. This is not investment advice.

## The rule

Once a month, at the last close:

1. Measure each fund's 60-trading-day total return (SHY 1–3y, IEF 7–10y, TLT 20y+ Treasuries).
2. IEF and TLT are eligible only if that return is positive. SHY is always eligible.
3. Weight the eligible funds by 1 / (20-day realised volatility).
4. Trade on the next day's return. Each trade costs 2 bp × traded notional.

## What it found

Data through 4 Dec 2026. The site updates itself monthly, so its figures are the current ones.

| 2 Jan 2004 → 4 Dec 2026 | $10,000 became | Per year | Worst fall | 2022 | Sharpe over T-bills |
|---|---:|---:|---:|---:|---:|
| **The rule** | **$16,720** | **2.27%** | **−7.1%** | **−4.8%** | **0.19** |
| Short bonds only (SHY) | $15,346 | 1.89% | −5.7% | −3.9% | 0.06 |
| Bond market (AGG) | $19,505 | 2.96% | −18.4% | −13.0% | 0.24 |
| Cash (3-month T-bills) | $15,059 | 1.80% | 0.0% | +2.0% | — |

- **The rule avoided the big bond crashes but did not reliably beat short bonds.** Against SHY its CAGR difference is +0.38% a year, with a 95% block-bootstrap interval of −0.12% to +0.94%. Every comparison with the simpler alternatives has an interval that includes zero.
- **Luck or skill.** One Sharpe is used throughout: daily excess return over T-bills on the window above. PSR is 0.82. The Deflated Sharpe over all 35 settings run is 0.63, and the CSCV probability of backtest overfitting is 0.43. All are below the 0.95 convention.
- **Timing and settings luck.** Trading on each of the last 19 days of the month, the published day ranks 10th of 19. Of the 35 look-back settings, 86% beat SHY since 2004. The best setting before 2004 ranks 33rd of 35 after it.
- **Out of sample, 1962–2003.** The three funds were rebuilt daily from FRED constant-maturity yields, and the rule was run unchanged. Its worst fall was −8.4%, against −18.7% for the medium-bond stand-in and −26.1% for the long one. Simply holding short bonds did about as well: 7.46% a year against 7.58%.
- **Fixed-income checks.** A mix with the rule's average duration and no timing grew less and fell further in both periods. Adding a carry filter (yield over cash plus roll-down) helped a little in both periods. Since 2004 the gain is +0.10% a year, with an interval of −0.06% to +0.29%. It was tested after publication, so it is **not adopted**.
- **Live record.** The settings went public on 27 Sep 2026. Since then, the rule is +1.02% over two complete months, SHY +1.02% and AGG +2.48%. That is far too early to judge.

[![The technical report](docs/images/technical.jpg)](https://quantitative-fixed-income-research.vercel.app/technical#worth)

## How the numbers stay honest

- **One source of truth.** Every figure on the site is read from JSON that the Python pipeline writes. Site text uses placeholders such as `{{s.strategy.cagr|pct2}}`, never typed numbers, and a test rejects any hand-typed `%` or `$` figure.
- **Checked claims.** Each sentence that depends on the data has a claim that is evaluated against the data in `tests/test_site_content.py`. If a monthly update changes the data so that a sentence stops being true, the build fails.
- **One engine, two languages.** The browser lab runs a TypeScript port of the backtest. A parity test requires it to match Python to 1e-9 for every daily NAV, rebalance and metric.
- **No look-ahead.** Every rebalance is audited, so no decision uses data from after its signal date.
- **Append-only live record.** `analytics/track_record.py` adds a month only once the month is complete. It refuses to run if an earlier month would change by more than 5 bp.

## Run it

Requirements: Python 3.11+ and Node 20+.

```bash
pip install -r requirements.txt
npm ci

python run_pipeline.py          # prices → signals → backtest → metrics → JSON in public/data
python -m pytest -q             # 150+ tests, including content claims and TS/Python parity
npm run lint && npm run build   # static site
npm run dev                     # http://localhost:3000
```

### Monthly update

```bash
python -m analytics.monthly_update   # fetch → pin the last complete month → rerun every study
```

The script fetches fresh prices and yields, from Yahoo Finance, FRED, the U.S. Treasury and iShares.
It sets the data end to the last complete month and reruns the pipeline and every study (robustness,
alternatives, timing, 1962 history, settings map, carry, live record). The
`Monthly update` GitHub Actions workflow runs it on the 3rd of each month. It commits the new data
only if all tests and the production build pass, and the Vercel deployment follows that commit.

## Repository

```
analytics/        Python research code: data, backtest, metrics and each study
  backtest.py       the engine (signals, weights, lag, costs, look-ahead audit)
  alternatives.py   simpler alternatives with block-bootstrap differences
  robustness.py     PSR, Deflated Sharpe, CSCV probability of backtest overfitting
  timing_luck.py    every rebalance day of the month
  settings_map.py   35 look-back settings, real funds and rebuilt history
  long_history.py   1962–2003 funds rebuilt from FRED yields
  carry.py          carry signal and duration-matched benchmark
  track_record.py   append-only live record since publication
  monthly_update.py the scheduled refresh
app/              Next.js routes: / (story), /technical, /technical/appendix
components/site/  story and report chapters
content/site.ts   all site text, plain and technical, with data placeholders and claims
lib/              data loading, text rendering, the browser backtest engine
public/data/      generated JSON read by the site
tests/            pytest suite
docs/             design and method notes by phase
```

## Limitations

- These are backtests on public data. The 2004 start is set by when the funds began trading. Before 2004 the funds are rebuilt from yields, and that rebuild ignores bid–ask costs, which were larger then.
- Weights are held at target between rebalances. Letting them drift and trading back each month ends at $16,700 instead of $16,720.
- The appendix (`/technical/appendix`) is the full research workbench. It sends every daily series and is slow on phones; the story and the technical report are built for phones.
- The rule was designed after 2004–2026 had happened. The only truly out-of-sample evidence is the 1962–2003 rebuild and the live record.

## Licence

[MIT](LICENSE). Data belongs to its providers: Yahoo Finance, FRED (Federal Reserve Bank of St. Louis), the U.S. Treasury and iShares.
