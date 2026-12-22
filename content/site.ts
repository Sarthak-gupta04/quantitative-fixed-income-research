// Website copy for the redesigned site.
//
// Rules (enforced by tests/test_site_content.py):
//  * No hand-typed statistics. Every number is a placeholder {{path|format}}
//    resolved by lib/content.ts against the published data files.
//  * Every qualitative statement that depends on the data ("lost less than
//    bonds", "beat AGG in the holdout") is listed in `claims` with a condition
//    that the tests evaluate, so a data refresh cannot silently make it false.
//  * `simple` is for readers with no finance background; `expert` is for
//    practitioners. Both must be true; neither may overstate the evidence.
//
// Placeholder roots: s (metrics.series), years (calendar years by year),
// crisis (episodes by id), rb (robustness), funds, summary (summary_stats),
// meta, holdout (holdout periods), latest (latest signal), sens (sensitivity),
// alt (site/alternatives.json), timing (site/timing.json), hist (site/long_history.json),
// smap (site/settings_map.json), carry (site/carry.json), live (site/track_record.json),
// alt_extra_vs_shy, start_dollars, rebalances, beat_agg_years, years_count, corr.
// List items are addressed by index, e.g. ...cagr_difference_ci95.0.
// Formats: pct0 pct1 pct2 (percent), spct1 (signed), apct1 (absolute value),
// usd0 (dollars), num2, int, pp2 (percentage points), date, year.

export type Copy = { simple: string; expert: string };

export const person = {
  name: "Sarthak Gupta",
  degree: "BBA — Decision Science",
  university: "CHRIST University, Bengaluru",
  github: "https://github.com/Sarthak-gupta04",
  linkedin: "https://www.linkedin.com/in/sarthak-gupta-10868624b",
  repository: "https://github.com/Sarthak-gupta04/quantitative-fixed-income-research",
  cv: null as string | null, // add a CV link when available
  skills: ["Python", "pandas", "NumPy", "pytest", "TypeScript", "React", "Next.js", "Backtesting", "Risk metrics", "Statistical testing", "Data validation"],
};

export const hero = {
  eyebrow: "Independent quantitative research",
  headline: {
    simple: "A bond rule that avoided the big bond crashes, tested back to {{hist.periods.before.start|year}}.",
    expert: "Trend and volatility rules on U.S. Treasuries, tested honestly against simpler alternatives and back to {{hist.periods.before.start|year}}.",
  } satisfies Copy,
  sub: {
    simple: "Once a month, this rule moves money between short, medium and long U.S. government bonds. In 2022 the bond market lost {{crisis.2022.returns.agg|apct1}}; the rule lost {{crisis.2022.returns.strategy|apct1}}. Rebuilt back to {{hist.periods.before.start|year}}, its worst fall was {{hist.periods.all.series.strategy.max_drawdown|apct1}}. The catch, shown in full below: simply holding short-term bonds did almost as well.",
    expert: "Monthly {{meta.momentum_window_days|int}}-day momentum filter and inverse {{meta.volatility_window_days|int}}-day volatility sizing across SHY, IEF and TLT, {{meta.start_date|year}}–{{meta.end_date|year}}, net of costs. Compared with simpler alternatives, a carry signal and a duration-matched benchmark using block-bootstrap intervals; rebalance-day timing luck, a {{smap_facts.cells|int}}-setting map, T-bill Sharpe, Deflated Sharpe and CSCV overfitting tests; an out-of-sample run on Treasuries rebuilt from yields, {{hist.periods.before.start|year}}–{{hist.periods.before.end|year}}; and a live record since publication.",
  } satisfies Copy,
  proof: [
    { label: "2022", value: "{{crisis.2022.returns.strategy|spct1}}", context: "Bond market: {{crisis.2022.returns.agg|spct1}}" },
    { label: "Worst fall, {{meta.start_date|year}}–{{meta.end_date|year}}", value: "{{s.strategy.max_drawdown|pct1}}", context: "Bond market (AGG): {{s.agg.max_drawdown|pct1}}" },
    { label: "Worst fall, {{hist.periods.before.start|year}}–{{hist.meta.end_date|year}}", value: "{{hist.periods.all.series.strategy.max_drawdown|pct1}}", context: "Medium bonds: {{hist.periods.all.series.ief.max_drawdown|pct1}}" },
  ],
};

export const chapters = {
  bonds: {
    title: "Bonds in 60 seconds",
    steps: [
      { simple: "A bond is a loan. You lend money to the U.S. government; it pays you interest and returns your money at the end.",
        expert: "Treasuries are default-free nominal claims; returns come from coupon income and price changes driven by yields." },
      { simple: "When interest rates rise, older bonds paying less interest are worth less, so their price falls. Rates and bond prices move like a seesaw.",
        expert: "Price sensitivity to a parallel yield shift is approximately −duration × Δy (first order; convexity ignored)." },
      { simple: "The longer the loan, the bigger the swing. A 20-year bond moves far more than a 2-year bond when rates change.",
        expert: "Effective durations: SHY {{funds.SHY.facts.effective_duration_years|num2}}y, IEF {{funds.IEF.facts.effective_duration_years|num2}}y, TLT {{funds.TLT.facts.effective_duration_years|num2}}y (iShares)." },
      { simple: "The rule chooses between three funds of government bonds: short (safest), medium, and long (most sensitive).",
        expert: "Universe: SHY (1–3y), IEF (7–10y), TLT (20y+); benchmark AGG (U.S. aggregate investment grade)." },
    ] satisfies Copy[],
  },

  rule: {
    title: "The rule",
    steps: [
      { simple: "Once a month, check whether each bond fund has been rising or falling over roughly the last three months.",
        expert: "At each month-end close compute {{meta.momentum_window_days|int}}-trading-day total-return momentum P_t / P_(t−L) − 1." },
      { simple: "Only hold the medium and long funds if they have been rising. The short fund is always allowed: it is the safe harbour.",
        expert: "IEF and TLT are eligible iff momentum > 0; SHY is always eligible. If neither is eligible, hold only SHY." },
      { simple: "Put more money in the calmer funds and less in the jumpy ones.",
        expert: "Weights ∝ 1 / σ, with σ the annualised {{meta.volatility_window_days|int}}-day realised volatility of each eligible fund." },
      { simple: "Make the trade the next day, and pay a small cost every time money moves.",
        expert: "Signals at the close of t take effect on the next trading day's return; {{meta.transaction_cost_bps|num2}} bps × gross traded notional. Weights are held at target between rebalances (an uncharged daily re-mix); letting them drift and trading back each month ends at {{alt.meta.drifting_weights.final_value_of_10000|usd0}} instead of {{s.strategy.final_value_of_10000|usd0}}." },
    ] satisfies Copy[],
  },

  result: {
    title: "What happened",
    growth: {
      simple: "{{start_dollars|usd0}} invested at the start of {{meta.start_date|year}} grew to {{s.strategy.final_value_of_10000|usd0}} with the rule, versus {{s.agg.final_value_of_10000|usd0}} in the bond market and {{s.cash.final_value_of_10000|usd0}} in cash.",
      expert: "Net CAGR {{s.strategy.cagr|pct2}} vs AGG {{s.agg.cagr|pct2}} and T-bills {{s.cash.cagr|pct2}}; volatility {{s.strategy.annualized_volatility|pct2}} vs {{s.agg.annualized_volatility|pct2}}; max drawdown {{s.strategy.max_drawdown|pct1}} vs {{s.agg.max_drawdown|pct1}}; Sharpe over T-bills {{s.strategy.sharpe_tbill|num2}} vs {{s.agg.sharpe_tbill|num2}}. {{meta.start_date|date}} to {{meta.end_date|date}}.",
    } satisfies Copy,
    tradeoff: {
      simple: "The rule gave up some growth for a much smoother ride: its worst fall was {{s.strategy.max_drawdown|apct1}}, the bond market's {{s.agg.max_drawdown|apct1}}.",
      expert: "The trade-off is risk, not return: lower CAGR than AGG, roughly half the volatility, and about a third of the maximum drawdown.",
    } satisfies Copy,
    stocks: {
      simple: "Stocks grew far more, to {{s.spy.final_value_of_10000|usd0}}, but fell {{s.spy.max_drawdown|apct1}} at their worst. This rule is about the safe part of a portfolio, not beating stocks.",
      expert: "SPY is shown for context only (CAGR {{s.spy.cagr|pct1}}, max drawdown {{s.spy.max_drawdown|pct1}}). Daily correlation of the strategy with SPY is {{corr.strategy_spy|num2}}.",
    } satisfies Copy,
  },

  crises: {
    title: "Five moments that tested it",
    episodes: [
      { id: "gfc",
        simple: "As stocks fell {{crisis.gfc.returns.spy|apct1}}, the rule gained {{crisis.gfc.returns.strategy|pct1}}, more than the bond market's {{crisis.gfc.returns.agg|pct1}}.",
        expert: "{{crisis.gfc.start_date|date}} → {{crisis.gfc.end_date|date}}: strategy {{crisis.gfc.returns.strategy|spct1}}, AGG {{crisis.gfc.returns.agg|spct1}}, SPY {{crisis.gfc.returns.spy|spct1}}; 10Y yield {{crisis.gfc.ten_year_yield.change_pp|pp2}}.",
      },
      { id: "lag-years",
        simple: "The honest part: after the crisis, the rule mostly sat in the safe fund and missed a long rally. It made {{crisis.lag-years.returns.strategy|pct1}} in four years; the bond market made {{crisis.lag-years.returns.agg|pct1}}.",
        expert: "2009–2012: average SHY weight {{crisis.lag-years.average_allocation.SHY|pct0}}; strategy {{crisis.lag-years.returns.strategy|spct1}} vs AGG {{crisis.lag-years.returns.agg|spct1}}. Defensive positioning lagged a falling-yield regime.",
      },
      { id: "taper",
        simple: "In 2013, rates jumped when the Federal Reserve hinted at slowing its support. The bond market fell {{crisis.taper.returns.agg|apct1}}; the rule lost only {{crisis.taper.returns.strategy|apct1}}.",
        expert: "Taper tantrum ({{crisis.taper.start_date|date}} → {{crisis.taper.end_date|date}}): 10Y {{crisis.taper.ten_year_yield.change_pp|pp2}}; strategy {{crisis.taper.returns.strategy|spct1}} vs AGG {{crisis.taper.returns.agg|spct1}}.",
      },
      { id: "covid",
        simple: "In the COVID crash, stocks fell {{crisis.covid.returns.spy|apct1}} in about a month. The rule gained {{crisis.covid.returns.strategy|pct1}}; even the bond market slipped {{crisis.covid.returns.agg|apct1}}.",
        expert: "{{crisis.covid.start_date|date}} → {{crisis.covid.end_date|date}}: strategy {{crisis.covid.returns.strategy|spct1}}, AGG {{crisis.covid.returns.agg|spct1}}, SPY {{crisis.covid.returns.spy|spct1}}.",
      },
      { id: "2022",
        simple: "In 2022 rates rose faster than in decades, and stocks fell too. The bond market lost {{crisis.2022.returns.agg|apct1}}; the rule lost {{crisis.2022.returns.strategy|apct1}}, because it had moved almost entirely into the safe fund.",
        expert: "Calendar 2022: 10Y {{crisis.2022.ten_year_yield.change_pp|pp2}}; average SHY weight {{crisis.2022.average_allocation.SHY|pct0}}; strategy {{crisis.2022.returns.strategy|spct1}} vs AGG {{crisis.2022.returns.agg|spct1}} and SPY {{crisis.2022.returns.spy|spct1}}.",
      },
    ] satisfies (Copy & { id: string })[],
  },

  alternatives: {
    title: "Was the rule worth it?",
    intro: {
      simple: "A rule is only worth having if it beats the simple things you could do instead. Here it is against five of them, tested the same way with the same trading costs.",
      expert: "Five simpler alternatives plus AGG on the same dates, execution lag and {{alt.meta.transaction_cost_bps|num2}} bp cost model. Differences use daily strategy-minus-alternative returns; intervals are 95 percent stationary block bootstrap ({{alt.meta.bootstrap.resamples|int}} resamples, mean block {{alt.meta.bootstrap.mean_block_length_days|int}} days).",
    } satisfies Copy,
    points: [
      { id: "shy",
        simple: "Against simply holding short-term bonds, the safest choice, the rule grew {{alt.series.strategy.cagr|pct2}} a year versus {{alt.series.shy.cagr|pct2}}, and was ahead in {{alt.versus.shy.rolling_3y.share_strategy_ahead|pct0}} of three-year stretches. Short bonds fell less at their worst ({{alt.series.shy.max_drawdown|apct1}} versus {{alt.series.strategy.max_drawdown|apct1}}).",
        expert: "vs SHY: ΔCAGR {{alt.versus.shy.cagr_difference|spct2}}, 95 percent CI {{alt.versus.shy.bootstrap.cagr_difference_ci95.0|spct2}} to {{alt.versus.shy.bootstrap.cagr_difference_ci95.1|spct2}}; IR {{alt.versus.shy.information_ratio|num2}}, P(IR > 0) {{alt.versus.shy.probability_information_ratio_above_zero|num2}}; ahead in {{alt.versus.shy.rolling_3y.share_strategy_ahead|pct0}} of rolling 3-year windows. SHY max drawdown {{alt.series.shy.max_drawdown|pct1}}, volatility {{alt.series.shy.annualized_volatility|pct2}}, 2022 {{alt.series.shy.episodes.2022|spct1}}." },
      { id: "static",
        simple: "A fixed mix with the rule's average holdings (which you could only choose with hindsight) grew to {{alt.series.static_mix.final_value_of_10000|usd0}} and fell up to {{alt.series.static_mix.max_drawdown|apct1}}. The rule did better on both.",
        expert: "Static mix SHY {{alt.meta.static_mix_weights.SHY|pct1}} / IEF {{alt.meta.static_mix_weights.IEF|pct1}} / TLT {{alt.meta.static_mix_weights.TLT|pct1}} (hindsight): CAGR {{alt.series.static_mix.cagr|pct2}}, max drawdown {{alt.series.static_mix.max_drawdown|pct1}}; ΔCAGR CI {{alt.versus.static_mix.bootstrap.cagr_difference_ci95.0|spct2}} to {{alt.versus.static_mix.bootstrap.cagr_difference_ci95.1|spct2}}." },
      { id: "filter",
        simple: "Without the trend filter, growth was about the same, but the worst fall deepened from {{alt.series.strategy.max_drawdown|apct1}} to {{alt.series.inverse_vol.max_drawdown|apct1}} and the 2022 loss from {{alt.series.strategy.episodes.2022|apct1}} to {{alt.series.inverse_vol.episodes.2022|apct1}}. The filter's job is protection.",
        expert: "Inverse-volatility without the filter: CAGR {{alt.series.inverse_vol.cagr|pct2}}, volatility {{alt.series.inverse_vol.annualized_volatility|pct2}}, max drawdown {{alt.series.inverse_vol.max_drawdown|pct1}}; P(IR > 0) of the filter {{alt.versus.inverse_vol.probability_information_ratio_above_zero|num2}}." },
      { id: "duration",
        simple: "Holding the rule's average sensitivity to interest rates all the time, with no timing at all, grew a little less and fell further ({{carry.periods.real.series.duration_matched.max_drawdown|apct1}}). The timing mainly buys smaller falls.",
        expert: "Duration-matched SHY/IEF mix at the rule's average {{carry.periods.real.duration_target_years|num2}}y (hindsight): CAGR {{carry.periods.real.series.duration_matched.cagr|pct2}}, max drawdown {{carry.periods.real.series.duration_matched.max_drawdown|pct1}}, 2022 {{carry.periods.real.series.duration_matched.return_2022|spct1}}; rule minus it {{carry.periods.real.versus_rule.duration_matched.cagr_difference|spct2}} reversed, CI {{carry.periods.real.versus_rule.duration_matched.bootstrap.cagr_difference_ci95.0|spct2}} to {{carry.periods.real.versus_rule.duration_matched.bootstrap.cagr_difference_ci95.1|spct2}}. On 1962–2003: max drawdown {{carry.periods.before.series.duration_matched.max_drawdown|pct1}} vs {{carry.periods.before.series.strategy.max_drawdown|pct1}}." },
      { id: "carry",
        simple: "A second classic bond signal, carry (do longer bonds pay more than cash?), helped a little when added to the trend, both since 2004 and before. I have not changed the published rule: picking a new version after seeing the results is the overfitting this site warns about. The live record will tell.",
        expert: "Requiring carry > 0 as well as momentum > 0: CAGR {{carry.periods.real.series.trend_and_carry.cagr|pct2}} vs {{carry.periods.real.series.strategy.cagr|pct2}}, Sharpe {{carry.periods.real.series.trend_and_carry.sharpe_tbill|num2}} vs {{carry.periods.real.series.strategy.sharpe_tbill|num2}}; difference CI {{carry.periods.real.versus_rule.trend_and_carry.bootstrap.cagr_difference_ci95.0|spct2}} to {{carry.periods.real.versus_rule.trend_and_carry.bootstrap.cagr_difference_ci95.1|spct2}} (2004–), {{carry.periods.before.versus_rule.trend_and_carry.bootstrap.cagr_difference_ci95.0|spct2}} to {{carry.periods.before.versus_rule.trend_and_carry.bootstrap.cagr_difference_ci95.1|spct2}} (1962–2003). Post-publication variant: not adopted." },
      { id: "uncertain",
        simple: "None of these gaps is large enough to rule out luck: for every alternative, the plausible range of the difference includes zero.",
        expert: "All six 95 percent bootstrap intervals for ΔCAGR against the alternatives contain zero, including equal weight ({{alt.versus.equal_weight.cagr_difference|spct2}}) and AGG ({{alt.versus.agg.cagr_difference|spct2}})." },
    ] satisfies (Copy & { id: string })[],
  },

  honesty: {
    title: "What it did not do",
    points: [
      { simple: "Over the whole period it grew only a little faster than cash: {{s.strategy.cagr|pct1}} a year versus {{s.cash.cagr|pct1}} for Treasury bills.",
        expert: "Excess return over T-bills is small: CAGR {{s.strategy.cagr|pct2}} vs {{s.cash.cagr|pct2}}." },
      { simple: "After inflation, it slightly lost buying power ({{s.strategy.real.real_cagr|spct1}} a year). So did cash.",
        expert: "Real CAGR (CPI-U) {{s.strategy.real.real_cagr|spct2}} vs AGG {{s.agg.real.real_cagr|spct2}} and T-bills {{s.cash.real.real_cagr|spct2}}." },
      { simple: "Its reward for the risk taken, measured against cash, is modest and a little below the bond market's.",
        expert: "Sharpe over T-bills {{s.strategy.sharpe_tbill|num2}} (AGG {{s.agg.sharpe_tbill|num2}}). The same figure is used on every page; with a {{meta.risk_free_rate_annual|pct0}} cash rate it would be {{s.strategy.sharpe_rf0|num2}}." },
      { simple: "It trailed the bond market in most calendar years. Its value showed up mainly in bad years.",
        expert: "Strategy beat AGG in {{beat_agg_years|int}} of {{years_count|int}} calendar years; its contribution is concentrated in drawdown periods." },
    ] satisfies Copy[],
  },

  evidence: {
    title: "Is it real, or luck?",
    holdout: {
      simple: "Looking at the most recent stretch on its own, {{holdout.holdout.start_date|year}}–{{holdout.holdout.end_date|year}}, the rule grew {{holdout.holdout.strategy.cagr|pct1}} a year versus {{holdout.holdout.benchmark.cagr|pct1}} for the bond market. This is not a test of the future: the rule was designed after these years happened.",
      expert: "Sub-period {{holdout.holdout.start_date|date}} → {{holdout.holdout.end_date|date}}: CAGR {{holdout.holdout.strategy.cagr|pct2}} vs AGG {{holdout.holdout.benchmark.cagr|pct2}}, max drawdown {{holdout.holdout.strategy.maximum_drawdown|pct1}} vs {{holdout.holdout.benchmark.maximum_drawdown|pct1}}. Not out-of-sample: these years were observed before the rule was published. The 1962–2003 rebuild and the live record are the out-of-sample tests.",
    } satisfies Copy,
    confidence: {
      simple: "Statistics can estimate how likely a result is just luck. On its own, the chance the rule truly beats cash is {{rb.tbill_excess.psr_vs_zero|pct0}}. Allowing for all {{rb.tbill_excess.trials|int}} versions I ran, it is {{rb.tbill_excess.dsr|pct0}}. The usual bar for proof is 95 percent, so the evidence is suggestive, not conclusive.",
      expert: "Daily excess returns over T-bills, {{rb.meta.window.start_date|date}} → {{rb.meta.window.end_date|date}} (the headline window): Sharpe {{rb.tbill_excess.baseline_sharpe_annualised|num2}}, PSR(0) {{rb.tbill_excess.psr_vs_zero|num2}}, Deflated Sharpe over all {{rb.tbill_excess.trials|int}} settings run {{rb.tbill_excess.dsr|num2}} (expected best-of-{{rb.tbill_excess.trials|int}} Sharpe {{rb.tbill_excess.expected_max_sharpe_annualised|num2}}), CSCV PBO {{rb.tbill_excess.pbo.pbo|num2}} over the same {{rb.tbill_excess.trials|int}} ({{rb.tbill_excess.pbo.splits|int}} splits; {{rb.tbill_excess.pbo_pre_publication_shortlist.pbo|num2}} over the {{rb.meta.pre_publication_shortlist.length|int}} pre-publication settings). Below the 0.95 convention.",
    } satisfies Copy,
    timing: {
      simple: "I re-ran the rule trading on each of the last {{timing.spread.cagr.count|int}} trading days of the month. The day I use, the last one, landed in the middle: {{timing.spread.final_value_of_10000.baseline_rank_from_best|int}} of {{timing.spread.final_value_of_10000.count|int}}.",
      expert: "Rebalance-day timing luck: {{timing.spread.cagr.count|int}} offsets from the last trading day back, all on the headline window ({{timing.meta.common_start|date}} on; each offset set up from its own latest signal). CAGR {{timing.spread.cagr.min|pct2}}–{{timing.spread.cagr.max|pct2}}, T-bill Sharpe {{timing.spread.sharpe_tbill.min|num2}}–{{timing.spread.sharpe_tbill.max|num2}}, max drawdown {{timing.spread.max_drawdown.min|pct1}} to {{timing.spread.max_drawdown.max|pct1}}; the published day ranks {{timing.spread.final_value_of_10000.baseline_rank_from_best|int}} of {{timing.spread.final_value_of_10000.count|int}}; equal split across all days: CAGR {{timing.blended.cagr|pct2}}.",
    } satisfies Copy,
    settings: {
      simple: "Of all {{smap_facts.cells|int}} combinations of look-back windows from one month to a year, {{smap.panels.real.summary.share_ahead_of_short_bonds|pct0}} ended ahead of short bonds since {{meta.start_date|year}}. But the best setting before {{meta.start_date|year}} was one of the worst after it: no setting is reliably best.",
      expert: "{{smap_facts.cells|int}}-cell grid (momentum × volatility window). Real funds, {{smap.panels.real.start|date}} → {{smap.panels.real.end|date}} (longer look-backs warm up on 2002–2003 prices, so every cell shares the headline window): {{smap.panels.real.summary.share_ahead_of_short_bonds|pct0}} of cells beat SHY, median CAGR difference {{smap.panels.real.summary.median_vs_short_bonds|spct2}} (range {{smap.panels.real.summary.range_vs_short_bonds.0|spct2}} to {{smap.panels.real.summary.range_vs_short_bonds.1|spct2}}); 60/20 ranks {{smap.panels.real.summary.baseline_rank_by_sharpe|int}} by T-bill Sharpe. Rebuilt, {{smap.panels.before.start|date}} → {{smap.panels.before.end|date}}: {{smap.panels.before.summary.share_ahead_of_short_bonds|pct0}}, median {{smap.panels.before.summary.median_vs_short_bonds|spct2}}; 60/20 ranks {{smap.panels.before.summary.baseline_rank_by_sharpe|int}}. The pre-2004 best ({{smap_facts.best_before.momentum|int}}/{{smap_facts.best_before.volatility|int}}) ranks {{smap_facts.best_before.rank_real|int}} of {{smap_facts.cells|int}} after 2004: no stable optimum. The map selects nothing; its {{smap_facts.cells|int}} cells are the trial count in the Deflated Sharpe above.",
    } satisfies Copy,
    meter: {
      simple: "Every version you try makes a good-looking result more likely to be luck. The meter shows how much.",
      expert: "The lab recomputes the Deflated Sharpe Ratio from your own trials: the expected maximum Sharpe of N unskilled trials rises with N and with the dispersion of the trial Sharpes.",
    } satisfies Copy,
  },

  history: {
    title: "Would it have survived the 1970s?",
    intro: {
      simple: "The funds the rule uses only started trading in 2002, and the years since were mostly a time of falling interest rates. The real test is a long stretch of rising rates, like the 1970s. So I rebuilt what the three funds would have earned from the interest rates the Federal Reserve has published daily since 1962, and ran the same rule on them, unchanged.",
      expert: "Out-of-sample on 1962–2003: constant-maturity par Treasuries at the funds' weighted-average maturities ({{hist.meta.maturities_years.SHY|num2}}, {{hist.meta.maturities_years.IEF|num2}}, {{hist.meta.maturities_years.TLT|num2}} years) rebuilt daily from FRED H.15 constant-maturity yields, repriced with roll-down, less a {{hist.meta.expense_ratio|pct2}} fee; the unchanged 60/20 rule, one-day lag and {{hist.meta.transaction_cost_bps|num1}} bp cost. Rule returns from {{hist.meta.first_return_date|date}}.",
    } satisfies Copy,
    check: {
      simple: "Where both exist ({{meta.start_date|year}}–{{meta.end_date|year}}), the rebuilt version grew {{hist.validation.rule.cagr_standin|pct2}} a year against {{hist.validation.rule.cagr_real|pct2}} for the real rule and made the same in-or-out call in {{hist.validation.rule.same_defensive_call_share|pct0}} of months.",
      expert: "Validation {{hist.validation.rule.start|date}} → {{hist.validation.rule.end|date}}: monthly ρ of stand-ins with SHY/IEF/TLT {{hist.validation.funds.SHY.monthly_correlation|num2}}/{{hist.validation.funds.IEF.monthly_correlation|num2}}/{{hist.validation.funds.TLT.monthly_correlation|num2}}, CAGR gaps under a quarter point; the rule on stand-ins: CAGR {{hist.validation.rule.cagr_standin|pct2}} vs {{hist.validation.rule.cagr_real|pct2}}, max drawdown {{hist.validation.rule.max_drawdown_standin|pct1}} vs {{hist.validation.rule.max_drawdown_real|pct1}}, monthly ρ {{hist.validation.rule.monthly_correlation|num2}}, same defensive state in {{hist.validation.rule.same_defensive_call_share|pct0}} of {{hist.validation.rule.months_compared|int}} rebalances.",
    } satisfies Copy,
    falls: {
      simple: "The good news held. From {{hist.periods.before.start|year}} to {{hist.periods.before.end|year}} its worst fall was {{hist.periods.before.series.strategy.max_drawdown|apct1}}, against {{hist.periods.before.series.ief.max_drawdown|apct1}} for medium-term bonds and {{hist.periods.before.series.tlt.max_drawdown|apct1}} for long ones. It lost money in only {{hist.periods.before.series.strategy.losing_years|int}} of {{hist.periods.before.series.strategy.years|int}} calendar years.",
      expert: "{{hist.periods.before.start|date}} → {{hist.periods.before.end|date}}: max drawdown {{hist.periods.before.series.strategy.max_drawdown|pct1}} (IEF stand-in {{hist.periods.before.series.ief.max_drawdown|pct1}}, TLT {{hist.periods.before.series.tlt.max_drawdown|pct1}}); volatility {{hist.periods.before.series.strategy.annualized_volatility|pct2}}; {{hist.periods.before.series.strategy.losing_years|int}} losing calendar year of {{hist.periods.before.series.strategy.years|int}}; T-bill Sharpe {{hist.periods.before.series.strategy.sharpe_tbill|num2}}.",
    } satisfies Copy,
    short: {
      simple: "The sobering part: simply holding short bonds did about as well, {{hist.periods.before.series.shy.cagr|pct2}} a year against the rule's {{hist.periods.before.series.strategy.cagr|pct2}}, with a smaller worst fall ({{hist.periods.before.series.shy.max_drawdown|apct1}}). A gap that small could easily be luck.",
      expert: "Versus the SHY stand-in, 1962–2003: CAGR difference {{hist.versus_before.shy.cagr_difference|spct2}}, 95-percent stationary-bootstrap interval {{hist.versus_before.shy.bootstrap.cagr_difference_ci95.0|spct2}} to {{hist.versus_before.shy.bootstrap.cagr_difference_ci95.1|spct2}}, P(IR > 0) {{hist.versus_before.shy.probability_information_ratio_above_zero|num2}}, ahead in {{hist.versus_before.shy.rolling_3y.share_strategy_ahead|pct0}} of rolling 3-year windows. Indistinguishable from short duration alone.",
    } satisfies Copy,
    eras: {
      simple: "When rates climbed for years, from {{hist_era.rising.yield_from|rate1}} to {{hist_era.rising.yield_to|rate1}}, the rule grew {{hist_era.rising.series.strategy.cagr|pct1}} a year: far better than long bonds ({{hist_era.rising.series.tlt.cagr|pct1}}) but behind short bonds ({{hist_era.rising.series.shy.cagr|pct1}}) and cash ({{hist_era.rising.series.cash.cagr|pct1}}). Its small edge came in the long fall in rates that followed.",
      expert: "By 10-year-yield regime: rising ({{hist_era.rising.start|date}} → {{hist_era.rising.end|date}}, {{hist_era.rising.yield_from|rate1}} → {{hist_era.rising.yield_to|rate1}}) CAGR {{hist_era.rising.series.strategy.cagr|pct2}} vs SHY {{hist_era.rising.series.shy.cagr|pct2}}, T-bills {{hist_era.rising.series.cash.cagr|pct2}}, TLT {{hist_era.rising.series.tlt.cagr|pct2}}; falling (to {{hist_era.falling.end|date}}, low {{hist_era.falling.yield_to|rate1}}) {{hist_era.falling.series.strategy.cagr|pct2}} vs SHY {{hist_era.falling.series.shy.cagr|pct2}}. A 60-day trend filter whipsaws in a persistent bear market; the edge over short duration is regime-dependent. Era windows run from the 10-year yield's turning points, so they differ from the {{holdout.holdout.start_date|year}} sub-period above.",
    } satisfies Copy,
    stress: {
      simple: "In each of the {{hist.stress.length|int}} sharpest rises in rates since {{hist.periods.before.start|year}}, the rule lost far less than medium and long bonds, but short bonds did better still.",
      expert: "{{hist.stress.length|int}} stress windows, each from the 10-year yield's low to its high within a fixed search window: the rule beat the IEF and TLT stand-ins in every window and trailed the SHY stand-in in every window.",
    } satisfies Copy,
    duration: {
      simple: "On average its holdings reacted to rates like a bond lasting about {{hist.duration.real.average|num1}} years, against {{hist.duration.real.fund_average.IEF|num1}} for medium bonds. It does not predict rates.",
      expert: "Portfolio modified duration (stand-in durations × daily weights): mean {{hist.duration.real.average|num2}} over {{meta.start_date|year}}–{{meta.end_date|year}} (range {{hist.duration.real.min|num1}}–{{hist.duration.real.max|num1}}; IEF stand-in {{hist.duration.real.fund_average.IEF|num1}}), {{hist.duration.long.average|num2}} over {{hist.periods.before.start|year}}–{{hist.meta.end_date|year}}. Correlation of monthly duration with the next 12 months' change in the 10-year yield: {{hist.duration.real.corr_with_next_12m_yield_change|num2}} ({{meta.start_date|year}} on), {{hist.duration.long.corr_with_next_12m_yield_change|num2}} (whole history). Reactive, not predictive.",
    } satisfies Copy,
    costs: {
      simple: "Since {{meta.start_date|year}} the rule stays ahead of short bonds while each trade costs less than {{hist.costs.real.break_even_bps_vs_shy|num1}} basis points. Before, its edge vanished above {{hist.costs.before.break_even_bps_vs_shy|num1}}, less than trading bonds cost then.",
      expert: "Break-even one-way cost per unit traded (rule CAGR = SHY CAGR, both charged): {{hist.costs.real.break_even_bps_vs_shy|num1}} bp on {{meta.start_date|year}}–{{meta.end_date|year}} (turnover {{hist.costs.real.one_way_turnover_per_year|num1}}× a year), {{hist.costs.before.break_even_bps_vs_shy|num1}} bp on 1962–2003 ({{hist.costs.before.one_way_turnover_per_year|num1}}×). Versus the hindsight fixed mix: {{hist.costs.real.break_even_bps_vs_static_mix|num1}} and {{hist.costs.before.break_even_bps_vs_static_mix|num1}} bp. Historical Treasury bid-ask spreads before electronic trading were typically wider than the pre-2004 break-even.",
    } satisfies Copy,
    verdict: {
      simple: "Bottom line: over {{hist.periods.all.series.strategy.years|int}} years the rule kept its promise of small falls, but most of that came from leaning on short bonds. The trend signal added little on top.",
      expert: "Across the whole history the rule's drawdown control is robust and largely attributable to its short-duration tilt; the incremental value of the trend overlay over SHY is small, statistically indistinguishable from zero, cost-sensitive, and negative in persistent rising-rate regimes.",
    } satisfies Copy,
  },

  game: {
    title: "Beat the model",
    intro: {
      simple: "Each round shows one real month from history and two clues per fund: is it trending up or down, and is it calm or choppy? Split your money, then see what happened, and what the rule did.",
      expert: "Rounds replay saved month-end states. Clues are the model's own momentum sign and volatility versus that fund's prior median; outcomes are realised holding-period total returns.",
    } satisfies Copy,
  },

  lab: {
    title: "Strategy lab",
    intro: {
      simple: "Change the rule, switch off the trend filter, pick a different trading day or a fixed mix, and the whole history reruns in your browser, with the same calculation as the research code.",
      expert: "A TypeScript port of the Python engine runs client-side, including rebalance-day offsets, the unfiltered and fixed-mix alternatives; a parity test requires agreement to 1e-9 for every daily NAV, rebalance and metric.",
    } satisfies Copy,
  },

  current: {
    title: "Where the model stands now",
    text: {
      simple: "At its last monthly check ({{latest.signal_date|date}}) the rule held {{latest.target_weights.SHY|pct0}} short, {{latest.target_weights.IEF|pct0}} medium and {{latest.target_weights.TLT|pct0}} long bonds. This describes a research model; it is not advice.",
      expert: "Latest month-end signal {{latest.signal_date|date}} (data through {{meta.end_date|date}}; an incomplete month is not treated as a rebalance): SHY {{latest.target_weights.SHY|pct1}}, IEF {{latest.target_weights.IEF|pct1}}, TLT {{latest.target_weights.TLT|pct1}}. Not investment advice.",
    } satisfies Copy,
    live: {
      simple: "The rule's settings went public on GitHub on {{live.meta.repository_created|date}}, so every month since is a true test. After {{live.months.length|int}} complete months: the rule {{live.since_launch.rule|spct1}}, short bonds {{live.since_launch.shy|spct1}}, the bond market {{live.since_launch.agg|spct1}}. Far too early to judge; this record adds a month by itself and never rewrites one.",
      expert: "Live since the first post-publication signal ({{live.meta.first_live_signal|date}}; repository created {{live.meta.repository_created|date}} with the 60/20 settings): {{live.months.length|int}} complete months, cumulative rule {{live.since_launch.rule|spct2}}, SHY {{live.since_launch.shy|spct2}}, AGG {{live.since_launch.agg|spct2}}, T-bills {{live.since_launch.cash|spct2}}. Append-only; a scheduled job adds each completed month after the tests pass.",
    } satisfies Copy,
  },
};

export const research = {
  title: "Where this fits in the research",
  intro: {
    simple: "This project builds on published finance research — including studies that question it.",
    expert: "The rule combines two well-studied ideas, time-series momentum and volatility scaling. The evidence for both is real but contested, and this project's results sit inside that debate.",
  } satisfies Copy,
  papers: [
    { cite: "Moskowitz, Ooi & Pedersen (2012). Time Series Momentum. Journal of Financial Economics 104(2), 228–250.",
      finding: "An asset's own past 12-month return predicts its future return across 58 futures markets, including government bonds.",
      relation: "The eligibility rule is a time-series momentum filter, using a shorter lookback.", stance: "supports" },
    { cite: "Hurst, Ooi & Pedersen (2017). A Century of Evidence on Trend-Following Investing. Journal of Portfolio Management.",
      finding: "Trend following was profitable over more than a century and tended to do well in major crises.",
      relation: "Consistent with this project's crisis behaviour, though on a much narrower universe.", stance: "supports" },
    { cite: "Huang, Li, Wang & Zhou (2020). Time Series Momentum: Is It There? Journal of Financial Economics 135(3), 774–794.",
      finding: "Asset-by-asset tests find little predictability; the strategy's profits can be matched without it.",
      relation: "A reason to read this project's results as modest and uncertain.", stance: "challenges" },
    { cite: "Faber (2007). A Quantitative Approach to Tactical Asset Allocation. Journal of Wealth Management.",
      finding: "A simple monthly trend filter reduced drawdowns across asset classes with similar returns.",
      relation: "Same spirit: a transparent, monthly, rules-based risk filter.", stance: "supports" },
    { cite: "Antonacci (2014). Dual Momentum Investing. McGraw-Hill.",
      finding: "Combines absolute (trend) and relative momentum, with short-to-intermediate bonds as the defensive asset.",
      relation: "The SHY 'safe harbour' mirrors the use of short bonds as a defensive asset.", stance: "related" },
    { cite: "Keller & Keuning (2018). Breadth Momentum and the Canary Universe: Defensive Asset Allocation. SSRN working paper.",
      finding: "Uses short and intermediate Treasuries (SHY, IEF) as the defensive universe when risk signals turn negative.",
      relation: "A close cousin: Treasury ETFs as the destination of a momentum-based defensive switch.", stance: "related" },
    { cite: "Moreira & Muir (2017). Volatility-Managed Portfolios. Journal of Finance 72(4), 1611–1644.",
      finding: "Scaling exposure down when recent volatility is high improved risk-adjusted returns for equity factors.",
      relation: "Motivates sizing by inverse realised volatility.", stance: "supports" },
    { cite: "Harvey et al. (2018). The Impact of Volatility Targeting. Journal of Portfolio Management 45(1), 14–33.",
      finding: "Volatility targeting helps risk assets but has a negligible effect on Sharpe ratios for bonds.",
      relation: "Suggests the volatility sizing here mainly shapes risk rather than adds return.", stance: "challenges" },
    { cite: "Cederburg, O'Doherty, Wang & Yan (2020). On the Performance of Volatility-Managed Portfolios. Journal of Financial Economics 138(1), 95–117.",
      finding: "Across 103 strategies, volatility-managed versions do not systematically beat unmanaged ones out of sample.",
      relation: "Another reason not to overstate the sizing rule.", stance: "challenges" },
    { cite: "Bailey & López de Prado (2014). The Deflated Sharpe Ratio. Journal of Portfolio Management 40(5), 94–107.",
      finding: "Corrects a Sharpe ratio for the number of strategies tried and for non-normal returns.",
      relation: "Applied here to every setting of the rule that was run, and in the lab's overfitting meter.", stance: "method" },
    { cite: "Bailey, Borwein, López de Prado & Zhu (2017). The Probability of Backtest Overfitting. Journal of Computational Finance.",
      finding: "Combinatorially symmetric cross-validation estimates how often the in-sample winner underperforms out of sample.",
      relation: "Applied here across every setting of the rule that was run.", stance: "method" },
    { cite: "Hoffstein, Faber & Braun (2020). Rebalance Timing Luck: The (Dumb) Luck of Smart Beta. SSRN working paper.",
      finding: "Strategies that rebalance on a fixed calendar day can show large performance differences purely from which day is chosen.",
      relation: "Applied here by re-running the rule on every possible trading day of the month.", stance: "method" },
    { cite: "Koijen, Moskowitz, Pedersen & Vrugt (2018). Carry. Journal of Financial Economics 127(2), 197–225.",
      finding: "An asset's carry, its return if prices do not change, predicts returns across asset classes, including government bonds.",
      relation: "Tested here as a second filter for the medium and long funds, alone and combined with the trend.", stance: "related" },
    { cite: "Fama & Bliss (1987). The Information in Long-Maturity Forward Rates. American Economic Review 77(4), 680–692.",
      finding: "The slope of the yield curve forecasts excess returns on longer-term Treasuries.",
      relation: "The reason carry (yield over cash plus roll-down) is a natural bond signal to compare with trend.", stance: "related" },
    { cite: "Politis & Romano (1994). The Stationary Bootstrap. Journal of the American Statistical Association 89(428), 1303–1313.",
      finding: "Resampling random-length blocks of a time series keeps its short-term dependence when estimating uncertainty.",
      relation: "Used for the confidence intervals in the comparison with simpler alternatives.", stance: "method" },
    { cite: "Bailey & López de Prado (2012). The Sharpe Ratio Efficient Frontier. Journal of Risk.",
      finding: "Introduces the Probabilistic Sharpe Ratio, accounting for track length, skewness and kurtosis.",
      relation: "Used for the confidence that the true Sharpe exceeds zero.", stance: "method" },
  ],
};

export const glossary: { term: string; simple: string; expert: string }[] = [
  { term: "Bond", simple: "A loan you make to a government or company, which pays you interest.", expert: "A fixed-income claim paying coupons and principal." },
  { term: "Treasury", simple: "A bond issued by the U.S. government — considered among the safest investments.", expert: "U.S. government debt; default-free in nominal terms." },
  { term: "ETF", simple: "A fund that trades like a stock and holds a basket of investments.", expert: "Exchange-traded fund; here, iShares Treasury and aggregate bond ETFs." },
  { term: "Yield", simple: "The interest rate a bond effectively pays you if you buy it today.", expert: "Par yield / yield to maturity, in percent per year." },
  { term: "Duration", simple: "How much a bond's price moves when interest rates change. Bigger number, bigger swing.", expert: "Effective duration: approximate % price change for a 1 percentage-point parallel yield shift." },
  { term: "Yield curve", simple: "A line showing interest rates for short and long loans side by side.", expert: "Treasury par yields across maturities (1 month to 30 years)." },
  { term: "Inverted yield curve", simple: "When short-term rates are higher than long-term ones — often seen before recessions.", expert: "Negative 2s10s slope (10Y − 2Y < 0)." },
  { term: "Momentum", simple: "Whether something has been rising or falling recently.", expert: "Trailing total return over a lookback window; here P_t / P_(t−L) − 1." },
  { term: "Volatility", simple: "How jumpy an investment's price is.", expert: "Annualised standard deviation of daily returns." },
  { term: "Inverse-volatility weighting", simple: "Giving more money to calmer investments and less to jumpy ones.", expert: "w_i ∝ 1/σ_i across the eligible set." },
  { term: "Rebalancing", simple: "Resetting how money is split between investments, here once a month.", expert: "Monthly target update, effective the next trading day." },
  { term: "Backtest", simple: "Testing a rule on past data to see how it would have behaved.", expert: "Historical simulation of a rule-based strategy; not a live track record." },
  { term: "Look-ahead bias", simple: "Accidentally using information you could not have known at the time. This project checks for it automatically.", expert: "Using data from after the decision time; prevented here by a one-day execution lag and a programmatic audit." },
  { term: "Transaction cost", simple: "The small fee paid each time money is moved.", expert: "Modelled as bps × gross traded notional." },
  { term: "Basis point", simple: "One hundredth of a percent. Trading costs are usually quoted in basis points.", expert: "One hundredth of a percentage point; costs here are one-way, per unit of notional traded." },
  { term: "Break-even cost", simple: "The trading cost at which the rule's advantage would disappear completely.", expert: "The one-way cost per unit traded that equates the rule's CAGR with the comparator's, both charged." },
  { term: "Drawdown", simple: "How far an investment has fallen from its previous high.", expert: "NAV_t / max(NAV_0..t) − 1." },
  { term: "CAGR", simple: "The average yearly growth rate, as if growth were smooth.", expert: "(NAV_T / NAV_0)^(252/N) − 1." },
  { term: "Sharpe ratio", simple: "Reward per unit of risk, measured against cash. Higher is better.", expert: "Annualised mean daily return over 3-month T-bills divided by its standard deviation." },
  { term: "Risk-free rate", simple: "What you could earn with almost no risk, like a Treasury bill.", expert: "3-month T-bill (FRED DTB3), converted to a bond-equivalent yield." },
  { term: "Real return", simple: "Growth after accounting for rising prices (inflation).", expert: "Nominal growth deflated by CPI-U." },
  { term: "Benchmark", simple: "What you compare against — here, the whole U.S. bond market (AGG).", expert: "Passive buy-and-hold AGG, no costs." },
  { term: "Information ratio", simple: "How steadily one approach beat another, not just by how much.", expert: "Annualised mean of the return difference divided by its standard deviation (tracking error)." },
  { term: "Confidence interval", simple: "A range that likely contains the true answer. If it includes zero, the difference could be luck.", expert: "Here a 95 percent percentile interval from a stationary block bootstrap." },
  { term: "Bootstrap", simple: "Reshuffling history many times to see how much a result could vary by chance.", expert: "Resampling blocks of daily returns with replacement (Politis & Romano, 1994)." },
  { term: "Timing luck", simple: "Results that depend on which day of the month you happen to trade.", expert: "Dispersion of outcomes across rebalance-day offsets (Hoffstein, Faber & Braun, 2020)." },
  { term: "Rebuilt history", simple: "What the three funds would have earned before they existed, worked out from daily interest-rate records.", expert: "Constant-maturity par-bond total returns from FRED H.15 yields at each fund's average maturity, with roll-down and fees; validated against the funds on 2004–2026." },
  { term: "Settings map", simple: "The rule re-run with every combination of its two look-back windows, to see whether the chosen one was lucky.", expert: "A descriptive parameter-sensitivity surface; a robust rule sits on a plateau, not an isolated peak." },
  { term: "Sub-period (holdout)", simple: "A recent stretch looked at on its own. It is not a true test of the future here, because the rule was designed after it happened; the rebuilt 1962–2003 history and the live record are.", expert: "2020-onward evaluation with fixed parameters. Not out-of-sample: observed before publication." },
  { term: "Live record", simple: "The rule's results month by month since its settings went public, which it could not have been tuned to.", expert: "Append-only post-publication track record from the first month-end signal after the repository was created." },
  { term: "Carry", simple: "What a bond earns if interest rates stay where they are: its interest over cash, plus a small gain as it ages.", expert: "Yield minus the T-bill rate plus roll-down, y(M) − r + D·∂y/∂M (Koijen et al., 2018)." },
  { term: "Duration-matched", simple: "A fixed mix of short and medium bonds with the same average sensitivity to rates as the rule, but no timing.", expert: "SHY/IEF mix reset monthly to the rule's average modified duration (hindsight)." },
  { term: "Overfitting", simple: "Tuning a rule until it fits the past by luck — and then it fails in the future.", expert: "Selection bias from multiple testing on the same history." },
  { term: "Deflated Sharpe Ratio", simple: "A Sharpe ratio corrected for how many versions of the rule were tried.", expert: "PSR against the expected maximum Sharpe of N unskilled trials (Bailey & López de Prado, 2014)." },
  { term: "Probability of backtest overfitting", simple: "How often the best-looking version in one half of history disappoints in the other half.", expert: "CSCV estimate of P(in-sample best ranks below median out of sample)." },
];

// Facts that come from outside this project's data, with sources.
export const externalFacts: { id: string; text: string; sources: string[] }[] = [
  { id: "2022-worst-bond-year", text: "2022 was the worst year for U.S. bonds on record.",
    sources: ["https://www.bloomberg.com/news/articles/2022-12-31/treasuries-post-biggest-annual-loss-ever-as-inflation-takes-toll",
              "https://www.cnbc.com/2023/01/07/2022-was-the-worst-ever-year-for-us-bonds-how-to-position-for-2023.html"] },
  { id: "taper-tantrum", text: "In 2013, yields jumped after the Federal Reserve signalled it could slow its bond purchases (the 'taper tantrum').",
    sources: ["https://www.brookings.edu/articles/what-does-the-federal-reserve-mean-when-it-talks-about-tapering/",
              "https://www.stlouisfed.org/on-the-economy/2014/may/a-tame-taper"] },
  { id: "oct-2025-cpi", text: "No CPI value exists for October 2025 in FRED; the inflation line leaves that month blank.",
    sources: ["https://fred.stlouisfed.org/series/CPIAUCSL"] },
];

// Qualitative statements above, as conditions on the data. Each must be true.
export const claims: { id: string; text: string; check: string }[] = [
  { id: "2022-less-than-agg", text: "In 2022 the rule lost less than the bond market.", check: "crisis.2022.returns.strategy > crisis.2022.returns.agg" },
  { id: "2022-mostly-shy", text: "In 2022 it had moved almost entirely into the safe fund.", check: "crisis.2022.average_allocation.SHY >= 0.9" },
  { id: "2022-stocks-fell", text: "In 2022 stocks fell too.", check: "crisis.2022.returns.spy < 0" },
  { id: "mdd-better", text: "Its worst fall was smaller than the bond market's.", check: "s.strategy.max_drawdown > s.agg.max_drawdown" },
  { id: "mdd-third", text: "About a third of AGG's maximum drawdown.", check: "s.strategy.max_drawdown / s.agg.max_drawdown < 0.45" },
  { id: "vol-half", text: "Roughly half the volatility.", check: "s.strategy.annualized_volatility / s.agg.annualized_volatility < 0.6" },
  { id: "lower-cagr", text: "Lower growth than the bond market.", check: "s.strategy.cagr < s.agg.cagr" },
  { id: "spy-more", text: "Stocks grew far more.", check: "s.spy.final_value_of_10000 > 2 * s.strategy.final_value_of_10000" },
  { id: "gfc-gain", text: "The rule gained during the 2008 crisis, more than bonds.", check: "crisis.gfc.returns.strategy > crisis.gfc.returns.agg and crisis.gfc.returns.strategy > 0" },
  { id: "lag-missed", text: "2009–2012: it lagged the bond market, mostly in the safe fund.", check: "crisis.lag-years.returns.strategy < crisis.lag-years.returns.agg and crisis.lag-years.average_allocation.SHY > 0.5" },
  { id: "lag-falling-yields", text: "2009–2012 was a falling-yield regime.", check: "crisis.lag-years.ten_year_yield.change_pp < 0" },
  { id: "taper-only", text: "Taper tantrum: lost less than the bond market.", check: "crisis.taper.returns.strategy > crisis.taper.returns.agg and crisis.taper.returns.strategy < 0" },
  { id: "covid", text: "COVID: the rule gained while bonds slipped.", check: "crisis.covid.returns.strategy > 0 and crisis.covid.returns.agg < 0" },
  { id: "beats-cash-slightly", text: "Grew only a little faster than cash.", check: "s.strategy.cagr > s.cash.cagr and s.strategy.cagr - s.cash.cagr < 0.01" },
  { id: "real-negative", text: "Slightly lost purchasing power after inflation; so did cash.", check: "s.strategy.real.real_cagr < 0 and s.cash.real.real_cagr < 0" },
  { id: "sharpe-below-agg", text: "T-bill Sharpe slightly below the bond market's.", check: "s.strategy.sharpe_tbill < s.agg.sharpe_tbill" },
  { id: "trailed-most-years", text: "It trailed the bond market in most calendar years.", check: "beat_agg_years < years_count / 2" },
  { id: "holdout-beat", text: "In the holdout it grew faster than the bond market.", check: "holdout.holdout.strategy.cagr > holdout.holdout.benchmark.cagr" },
  { id: "not-significant", text: "Evidence is suggestive, not conclusive (below 0.95).", check: "rb.tbill_excess.dsr < 0.95 and rb.tbill_excess.psr_vs_zero < 0.95" },
  { id: "beats-shy", text: "The rule ended ahead of holding only short bonds.", check: "alt_extra_vs_shy > 0 and alt.series.strategy.cagr > alt.series.shy.cagr" },
  { id: "shy-safer", text: "Short bonds alone had a smaller worst fall and lost less in 2022.", check: "alt.series.shy.max_drawdown > alt.series.strategy.max_drawdown and alt.series.shy.episodes.2022 > alt.series.strategy.episodes.2022" },
  { id: "beats-static", text: "The rule beat the hindsight fixed mix on growth and worst fall.", check: "alt.series.strategy.final_value_of_10000 > alt.series.static_mix.final_value_of_10000 and alt.series.strategy.max_drawdown > alt.series.static_mix.max_drawdown" },
  { id: "filter-protects", text: "Without the filter: growth almost unchanged, deeper worst fall and 2022 loss.", check: "-0.002 < alt.series.strategy.cagr - alt.series.inverse_vol.cagr < 0.002 and alt.series.inverse_vol.max_drawdown < alt.series.strategy.max_drawdown and alt.series.inverse_vol.episodes.2022 < alt.series.strategy.episodes.2022" },
  { id: "volmatched", text: "Vol-matched AGG/cash grew slightly more but fell further.", check: "alt.series.agg_vol_matched.final_value_of_10000 > alt.series.strategy.final_value_of_10000 and alt.series.agg_vol_matched.cagr - alt.series.strategy.cagr < 0.005 and alt.series.agg_vol_matched.max_drawdown < alt.series.strategy.max_drawdown" },
  { id: "volmatched-same-risk", text: "The vol-matched mix has the rule's volatility.", check: "0.98 < alt.series.agg_vol_matched.annualized_volatility / alt.series.strategy.annualized_volatility < 1.02" },
  { id: "ci-include-zero", text: "Every 95-percent interval for the CAGR difference includes zero.", check: "alt.versus.shy.bootstrap.cagr_difference_ci95.0 < 0 < alt.versus.shy.bootstrap.cagr_difference_ci95.1 and alt.versus.static_mix.bootstrap.cagr_difference_ci95.0 < 0 < alt.versus.static_mix.bootstrap.cagr_difference_ci95.1 and alt.versus.inverse_vol.bootstrap.cagr_difference_ci95.0 < 0 < alt.versus.inverse_vol.bootstrap.cagr_difference_ci95.1 and alt.versus.equal_weight.bootstrap.cagr_difference_ci95.0 < 0 < alt.versus.equal_weight.bootstrap.cagr_difference_ci95.1 and alt.versus.agg_vol_matched.bootstrap.cagr_difference_ci95.0 < 0 < alt.versus.agg_vol_matched.bootstrap.cagr_difference_ci95.1 and alt.versus.agg.bootstrap.cagr_difference_ci95.0 < 0 < alt.versus.agg.bootstrap.cagr_difference_ci95.1" },
  { id: "timing-middle", text: "The last trading day landed in the middle of all possible days.", check: "timing.spread.final_value_of_10000.count / 4 <= timing.spread.final_value_of_10000.baseline_rank_from_best <= 3 * timing.spread.final_value_of_10000.count / 4" },
  { id: "now-mostly-short", text: "The rule currently holds mostly the short fund.", check: "latest.target_weights.SHY > 0.5" },
  { id: "hero-falls-1962", text: "Since 1962 the rule's worst fall was far smaller than medium bonds'.", check: "hist.periods.all.series.strategy.max_drawdown > hist.periods.all.series.ief.max_drawdown / 2" },
  { id: "standin-valid", text: "The rebuilt history reproduces the real rule closely on 2004-2026.", check: "hist.validation.rule.monthly_correlation > 0.98 and -0.0025 < hist.validation.rule.cagr_standin - hist.validation.rule.cagr_real < 0.0025 and hist.validation.rule.same_defensive_call_share > 0.9" },
  { id: "hist-small-falls", text: "1962-2003: much smaller worst fall than medium and long bonds; at most two losing years.", check: "hist.periods.before.series.strategy.max_drawdown > hist.periods.before.series.ief.max_drawdown / 2 and hist.periods.before.series.strategy.max_drawdown > hist.periods.before.series.tlt.max_drawdown / 2 and hist.periods.before.series.strategy.losing_years <= 2" },
  { id: "hist-shy-as-good", text: "1962-2003: short bonds grew about as fast, with a smaller worst fall; the gap could be luck.", check: "-0.005 < hist.periods.before.series.strategy.cagr - hist.periods.before.series.shy.cagr < 0.005 and hist.periods.before.series.shy.max_drawdown > hist.periods.before.series.strategy.max_drawdown and hist.versus_before.shy.bootstrap.cagr_difference_ci95.0 < 0 < hist.versus_before.shy.bootstrap.cagr_difference_ci95.1" },
  { id: "hist-rising-era", text: "Rising-rate era: better than long bonds, behind short bonds and cash; ahead of short bonds in the falling era.", check: "hist_era.rising.series.strategy.cagr > hist_era.rising.series.tlt.cagr and hist_era.rising.series.strategy.cagr < hist_era.rising.series.shy.cagr and hist_era.rising.series.strategy.cagr < hist_era.rising.series.cash.cagr and hist_era.falling.series.strategy.cagr > hist_era.falling.series.shy.cagr" },
  { id: "hist-stress", text: "Every stress window: the rule beat medium and long bonds and trailed short bonds.", check: "hist_stress.1968.returns.strategy > hist_stress.1968.returns.ief and hist_stress.1968.returns.strategy < hist_stress.1968.returns.shy and hist_stress.volcker.returns.strategy > hist_stress.volcker.returns.ief and hist_stress.volcker.returns.strategy < hist_stress.volcker.returns.shy and hist_stress.1987.returns.strategy > hist_stress.1987.returns.ief and hist_stress.1987.returns.strategy < hist_stress.1987.returns.shy and hist_stress.1994.returns.strategy > hist_stress.1994.returns.ief and hist_stress.1994.returns.strategy < hist_stress.1994.returns.shy and hist_stress.2013.returns.strategy > hist_stress.2013.returns.ief and hist_stress.2013.returns.strategy < hist_stress.2013.returns.shy and hist_stress.2022.returns.strategy > hist_stress.2022.returns.ief and hist_stress.2022.returns.strategy < hist_stress.2022.returns.shy and hist.stress.length == 6" },
  { id: "hist-duration", text: "Duration well below medium bonds; almost no link with future rate changes.", check: "hist.duration.real.average < hist.duration.real.fund_average.IEF / 2 and -0.15 < hist.duration.real.corr_with_next_12m_yield_change < 0.15 and -0.15 < hist.duration.long.corr_with_next_12m_yield_change < 0.15" },
  { id: "hist-costs", text: "Break-even cost comfortable since 2004, thin before.", check: "hist.costs.real.break_even_bps_vs_shy > 10 and hist.costs.before.break_even_bps_vs_shy < 10" },
  { id: "duration-matched-worse", text: "Holding the rule's average duration without timing grew less and fell further, in both periods.", check: "carry.periods.real.series.duration_matched.cagr < carry.periods.real.series.strategy.cagr and carry.periods.real.series.duration_matched.max_drawdown < carry.periods.real.series.strategy.max_drawdown and carry.periods.before.series.duration_matched.max_drawdown < carry.periods.before.series.strategy.max_drawdown" },
  { id: "carry-helped-a-little", text: "Adding carry to the trend helped a little in both periods, without deeper falls; carry alone fell further.", check: "0 < carry.periods.real.series.trend_and_carry.cagr - carry.periods.real.series.strategy.cagr < 0.005 and 0 < carry.periods.before.series.trend_and_carry.cagr - carry.periods.before.series.strategy.cagr < 0.005 and carry.periods.real.series.trend_and_carry.max_drawdown >= carry.periods.real.series.strategy.max_drawdown - 0.001 and carry.periods.before.series.trend_and_carry.max_drawdown >= carry.periods.before.series.strategy.max_drawdown - 0.001 and carry.periods.real.series.carry.max_drawdown < carry.periods.real.series.strategy.max_drawdown" },
  { id: "live-too-early", text: "The live record is far too short to judge.", check: "live.months.length < 36" },
  { id: "dsr-all-settings", text: "The Deflated Sharpe counts every setting in the settings map.", check: "rb.tbill_excess.trials == smap_facts.cells" },
  { id: "drift-close", text: "Letting weights drift between rebalances changes the result only slightly.", check: "-0.001 < alt.meta.drifting_weights.cagr - s.strategy.cagr < 0.001" },
  { id: "smap-broad", text: "Most settings beat short bonds in both periods; the pre-2004 best is among the worst after 2004.", check: "smap.panels.real.summary.share_ahead_of_short_bonds >= 0.75 and smap.panels.before.summary.share_ahead_of_short_bonds >= 0.6 and smap_facts.best_before.rank_real > smap_facts.cells - 6 and -0.003 < smap.panels.before.summary.median_vs_short_bonds < 0.003" },
];
