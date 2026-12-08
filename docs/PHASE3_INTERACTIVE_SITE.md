# Phase 3 — the interactive story site

Status: complete (2026-12-08). Look and feel is Phase 4; this phase is the
features, the story order and the interactions, with clean functional styling.

## Routes

| Route | What it is |
|---|---|
| `/` | The new story site (`app/(site)/`), plain-English by default with an Expert switch |
| `/research` | The previous full research dashboard, unchanged, for deep dives |
| `/research-brief` | Printable brief (unchanged) |

The home page HTML is about 0.3 MB (the old page embedded about 4 MB of JSON).
The lab's prices (`engine.json`) and the game's months (`game.json`) load only
when those sections are reached or started.

## Story order and interactions

| # | Chapter | Interaction |
|---|---|---|
| — | Hero | Three proof numbers; jump to story, lab or game |
| 01 | Bonds in 60 seconds | Interest-rate seesaw: slider (±3 points) moves the beam and the estimated price change of each fund (duration × rate change); "Try 2022" preset |
| 02 | The rule | Four-step walkthrough of the real 30 Nov 2026 decision: trend, allowed, jumpiness, money |
| — | Guess first | Guess the bond market's 2022 loss, then reveal it next to the rule's |
| 03 | What happened | The $10,000 race: animated growth chart (plays once on scroll; respects reduced motion), live scoreboard, scrubber, add stocks, inflation line |
| 04 | Five crises | Tabs: story, return bars, what the rule held, $10,000 path chart |
| 05 | Was the rule worth it? | Risk/return map (click a dot), "was it luck?" ranges, rule-vs-alternative growth chart, findings that link to the chart |
| 06 | What it did not do | Year-by-year rule-minus-bond-market bars, after-inflation and vs-cash numbers |
| 07 | Is it real, or luck? | Holdout, PSR / Deflated Sharpe meters, trading-day timing-luck strip |
| 08 | Beat the model | Five random real months: hidden date, the rule's clues, split your money, reveal and score |
| 09 | Yield curve | Animated monthly curve (play / scrub), a year-earlier ghost, inversion and recession badges, 10Y−2Y timeline you can click |
| 10 | Strategy lab | Trend and jumpiness look-backs, trend filter on/off, trading day, cost, or a fixed mix; reruns the whole history in the browser; overfitting meter (Deflated Sharpe over your own distinct trials, counted once you stop moving a control) |
| 11 | Where it stands now | Latest allocation |
| 12–13 | Research, glossary, sources | Paper filter by stance; searchable glossary (also as a floating "What does that mean" dialog); data sources and outside facts |

Every chart has a "Show the numbers" table or text equivalent; tooltips list
every series; entity colours are fixed site-wide (rule blue, bond market
orange, stocks aqua, cash yellow; funds short→long as light→dark blue).

## Checks

- Type check and production build pass; all Python tests pass (copy claims unchanged).
- Browser run (Playwright, desktop 1280 and phone 390): every interaction exercised
  (seesaw, rule steps, guess, race, crisis tabs, alternatives, game round, curve,
  lab load and rerun) with no console errors; no horizontal overflow on the phone layout.
- The old dashboard's verification script still passes at `/research`.

## Left for Phase 4 (design)

- Visual identity (type scale, colour, spacing, motion), dark mode, section transitions.
- The risk/return map's labels are small on phones.
- About section intentionally empty; LinkedIn link to be added at the end.
