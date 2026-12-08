# Phase 4 — Editorial design

The story page at `/` now looks like a long-form data article rather than a dashboard.
Phase 4 runs in three batches; this file records what each one changed.

## Batch 1 — design system, masthead, lead graphic, every chapter restyled

**Type** (loaded with `next/font/google` in `app/layout.tsx`)

| Role | Face | Used for |
|---|---|---|
| Reading | Newsreader (optical sizes) | headlines, standfirsts, body text, big numbers |
| Interface | IBM Plex Sans | buttons, labels, tables, chart text, captions |
| Labels | IBM Plex Mono | kickers, chapter numbers, table heads, dates |

The old dashboard at `/research` keeps Geist; those fonts are no longer preloaded on `/`.

**Colour.** Every token in `app/(site)/site.css` is written as `light-dark(light, dark)`, so the two
themes are chosen side by side rather than one being an automatic inversion of the other.
Warm paper (`#f7f3ec`) and ink (`#1a1814`) in light; warm near-black (`#12110f`) in dark.

Chart series keep one colour per entity across the whole page. The sets were checked with the
dataviz palette validator, every pair against every other (`--pairs all`), on each mode's surface:

| Entity | Light | Dark |
|---|---|---|
| The rule | `#1d5fb0` | `#5a93e0` |
| Bond market (AGG) | `#d4561c` | `#be4a1b` |
| Stocks | `#14946e` | `#05ab86` |
| Cash | `#d9a514` | `#c3972a` |
| Lab: your version | `#a3297a` | `#c85299` |
| Fund duration ramp (short → long) | `#86acd9` `#3d73b8` `#163d70` | `#2f5f9c` `#6d9ad6` `#c3d8f0` |

Light cash sits below 3:1 against the paper, so it is never the only carrier of a value:
every chart with cash has a legend and a "Show the numbers" table. Text on the fund fills uses
`--fund-*-ink`, which flips with the theme.

**Theme switch.** A small inline script in the root layout applies a saved choice
(`localStorage["qfi-theme"]`) before first paint, as the Next.js "preventing flash" guide
describes. With no saved choice the page follows the system setting. The sun/moon icon is
chosen in CSS, so the server render never disagrees with the client.

**Masthead.** Sticky, with chapter links that mark the chapter being read
(IntersectionObserver on the middle of the screen), a reading-progress line, the
Plain/Expert switch and the theme switch. Below 1080 px the links give way to a
"05 · Worth it?" label; below 560 px only the brand and switches remain.

**Lead graphic** (`components/site/HeroChart.tsx`). $10,000 in the rule, the bond market
and short bonds only, monthly since the end of 2003. It is drawn at its real pixel size
(measured with a ResizeObserver), draws itself once when it scrolls into view, and has
labels that ride the line ends. The 2022 band and its note fade in as the drawing reaches
that year. Afterwards it works as a crosshair chart with a tooltip; the arrow keys move the
crosshair, and a polite live region reads the month. Under reduced motion it appears
complete. On phones the 2022 note is dropped; its numbers are in the tiles directly below.

**Chapters.** Boxes are gone. Each chapter opens with an ink rule, a mono kicker
("03 Results") and a serif headline. Figures sit under a hairline with a sans title.
Only the tools you operate (lab controls and output, the game, the overfitting meter)
sit on a raised surface. Lists of findings and limits are numbered in mono, tabs are
underlined, and sliders have a hairline track with an ink thumb.

**Checks.** `tsc`, `next build`, the 137 Python tests, and Playwright screenshots of every
chapter in light (1280 px), dark (1280 px) and mobile (390 px). None of the screenshot runs
logged console errors or overflowed horizontally.

## Still to do

- **Batch 2, chart polish.**
  - Even year ticks on the Recharts charts.
  - Rounder y ticks on the crisis charts.
  - A larger risk map on phones.
  - A fade at the edge of the crisis tab strip.
  - Signature moments for the seesaw, race and curve.
  - Game and lab finish.
  - Use of the empty right side of the 2022 guess band.
- **Batch 3, release.**
  - Accessibility pass.
  - Performance pass.
  - New share image (`app/opengraph-image.tsx`).
  - Final QA.
- **About.** Empty until LinkedIn is added.
