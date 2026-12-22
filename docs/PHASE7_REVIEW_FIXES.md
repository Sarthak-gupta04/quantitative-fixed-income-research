# Phase 7: fixes from the hard review

A strict review of the two-page site scored it 7.5 out of 10 and listed seven
problems. This phase works through all seven.

## 1. One set of numbers

- **One Sharpe ratio everywhere: excess return over T-bills.**
  - The rule's is 0.19; AGG's is 0.24.
  - The zero-rate version appears once, labelled as such.
- **One PSR, also against T-bills: 0.82.**
  - The Deflated Sharpe counts all 35 settings that were tried: 0.63.
- **Every figure that covers a different period names its window.** Examples:
  - "Worst fall, 2004–2026"
  - "Worst fall, 1962–2026"
  - the sub-period panel
  - the live record
- **No hand-typed numbers.** A test fails the build if any text contains a typed
  percentage or dollar amount; every number comes from a placeholder.
- **No rounding drift.** Page data is no longer rounded before it is sent.
  Rounding to six significant figures had turned $16,720.46 into $16,721 on one
  chart, beside text that said $16,720.

## 2. A shorter story

- **Length.** All the story's visible text, chart labels included, fell from
  about 5,250 words to about 2,600. The prose itself is about 1,800 words.
- **Moved to the report.** The heavy material now lives in `/technical`:
  - the timing strip
  - the settings map
  - the sub-period test
  - the gap plot
  - the rate eras, stress table, duration chart and cost table
- **Story chapters end with specific links.** Each "In the technical report" link
  names the section it opens.

## 3. The repository

- **`.github/workflows/ci.yml`.** Runs on every push to `main` and on every pull
  request:
  1. rebuild the data
  2. pytest
  3. ESLint
  4. TypeScript
  5. the production build
- **`.github/workflows/monthly-update.yml`.** Refreshes data, tests and builds on
  the 3rd of each month, then commits the update.
- **Tooling and licence.**
  - `eslint.config.mjs`: the Next.js core-web-vitals and TypeScript rules.
  - `package-lock.json` is synced, so `npm ci` works on a clean checkout.
  - An MIT `LICENSE`.
- **`README.md`** opens with the live link and a screenshot.

## 4. Speed

Lighthouse 12, mobile, run in this repository's container.

"Simulated" is the throttling method PageSpeed Insights uses. Each score is the
median of three runs.

| | Story `/` | Report `/technical` |
|---|---|---|
| Before this phase | 70 | 70 |
| After (median, range) | 88 (86–93) | 88 (88–91) |
| Accessibility · best practices · SEO | 100 · 100 · 100 | 100 · 100 · 100 |

The container's CPU benchmark varied between about 950 and 1,550 from run to run.
Its faster runs scored 92–93. Scores on PageSpeed Insights depend on its own
machines, so check the deployed site at pagespeed.web.dev.

### What changed

- **Chapters wake when the reader nears them (`components/site/Defer.tsx`).**
  - Each chapter arrives as finished HTML.
  - React hydrates it empty and rebuilds it only within 600 px of view, or on
    touch or focus.
  - A chapter woken by scrolling renders as a transition, in slices the browser
    can interrupt.
- **The fade-in layer no longer measures every element at load.**
  - It used to read the position of every paragraph and panel on the page.
  - That forced the browser to lay out the chapters it was skipping
    (`content-visibility: auto`): about 420 ms at phone speed, the largest single
    cost.
  - It now measures each chapter once and observes the rest.
- **The chart library loads with the first chart (`components/site/LineFigure.tsx`).**
  - Every Recharts line chart is now one data-driven component, loaded by
    `Figure` in `components/site/ui.tsx`.
  - Recharts (108 KB compressed) is no longer part of the first download.
- **Long chart series are separate static files (`app/series/[name]/route.ts`).**
  - The series moved: the 1962 history, the crisis paths and the month-by-month
    yield curve.
  - They are prerendered at build time and fetched when their chapter wakes
    (`components/site/series.ts`).
  - The story's HTML fell from 430 KB to 220 KB.
  - The yield-curve chapter keeps a summary in the page data (its jump list,
    timeline and slope), so its server HTML is complete.
- **Fonts.**
  - The serif is one upright file with a weight axis only: 58 KB, against 273 KB
    for the optical-size and italic files it replaces.
  - The masthead's italic word is now set in the accent colour.
- **No Suspense boundary around each chapter.**
  - React sent large boundaries out of order and moved them into place with
    scripts.
  - That cost an extra layout while the page loaded.

### Tried and dropped

- **Waiting for the reader's first scroll before waking on-screen chapters.**
  - The fallback timer then woke them all at once inside the measured window.
  - One run reached 750 ms of blocking time.

### What is left

- **Next.js and React start-up.** Loading the framework's modules and starting
  hydration is the largest remaining task: about 110 ms at real speed. It is the
  same for any Next.js page.
- **The appendix (`/technical/appendix`).**
  - It is still a 2.7 MB page that scores 51 on mobile.
  - Its date readouts use the exact daily series, so they were not trimmed.
  - It is the research workbench, linked from the report, not one of the two
    reading pages.

## 5. Phones

- **The glossary button** sits in the top bar instead of floating over the text.
- **The year bars** (13 px wide on phones) are one large slider: drag, tap, or
  use the arrow keys.
- **Tap targets.** At 390 px there are no tap targets under 24 × 24 px on either
  page, and none in the appendix's source links.
- **In-page links** (the top bar, the report's contents) jump to the chapter and
  hold it there while the chapters above finish drawing. The browser's smooth
  scroll had aimed at positions that moved, landing up to 2,500 px away. Back and
  Forward do the same.
- **New pages:**
  - `app/not-found.tsx`: a styled 404 with links to the story, report and
    appendix; not indexed.
  - `app/robots.ts` and `app/sitemap.ts`. The sitemap dates come from the
    research data's build time.
- **Two console errors fixed:**
  - The hero chart could draw at zero width, giving a negative band width.
  - The yield curve could draw with a single month, giving NaN coordinates.

Checks at 390 px on both pages:
- no sideways scroll
- no console errors
- every fade-in fires
- every chart and series loads
- axe finds no violations in light or dark mode, including the 404

## 6. Fixed-income depth

- **Carry (`analytics/carry.py`).**
  - Requiring positive carry as well as positive trend adds 0.10% a year since
    2004. The 95% interval is −0.06% to +0.29%.
  - On the 1962–2003 rebuild its interval is +0.02% to +0.56%.
  - It is reported, not adopted: the rule was published first.
- **Duration-matched benchmark.**
  - A fixed SHY/IEF mix at the rule's average duration falls further than the
    rule: −9.4% against −7.1% since 2004, and −10.7% against −8.4% before 2004.
- **Live track record (`analytics/track_record.py`).**
  - It starts from the publication date and adds one row per complete month.
  - It refuses to rewrite a past month.
  - The monthly workflow extends it.

## 7. Release

- Every check passes: 164 tests, lint, types and the build.
- The branch was then pushed, PR #5 merged, and the production deployment
  checked.
