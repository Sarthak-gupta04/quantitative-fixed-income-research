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

## Batch 2 — two reading levels, motion, signature moments, /research restyle

**Two reading levels, two temperaments.** The Plain English / Expert switch now does more
than swap words.

- *Plain English* is for everyone, so it moves. Charts draw themselves, figures count up,
  and the main graphics play once when they scroll into view. The reader can take over at
  any time.
- *Expert* is for people who already know the field, so it stays still. There is no
  animation and figures appear at their final values. Data tables open by default, and the
  copy gives exact dates, yields and method notes.
- Both versions of every passage are in the HTML. The `data-mode` attribute on `<html>`
  picks one, and a head script sets it before first paint from `?mode=expert|plain` or the
  saved choice. An Expert link therefore never flashes Plain text.
- Switching keeps the reader's place on the page and briefly highlights the passages that
  changed.
- The hero invites finance readers to switch. In Expert mode it offers a copyable
  `?mode=expert` link and links to /research, the brief, and the code and tests.
- Motion also respects the reader's `prefers-reduced-motion` setting.

**Signature moments (Plain English).**

- *Seesaw.* It tilts to 2022's rise in rates by itself, and the bars follow.
- *Rule steps.* The steps play through on their own.
- *2022 guess.* Two 100-square waffles show the result: the lost squares fall away, and the
  reader's guess is outlined.
- *Race.* Ranked bars reorder as the lines race. Crisis bands appear as the race passes
  them, labelled with the year they belong to.
- *Crises.* Bars grow from zero and lines draw. The tab strip fades at its edges.
- *Risk map.* Dots pop in and the rule pulses. On phones the map is drawn at full width.
- *Evidence.* The year bars, the gauge and the strip of 19 possible rebalance days all animate in.
- *Yield curve.* It plays through history once. Inverted curves turn red, and chips jump to
  each inversion and to zero rates.
- *Game.* It opens with round previews, keeps a running tally, and ends with gain/loss bars
  measured from $10,000.
- *Lab.* Each metric shows ▲ better / ▼ worse against the baseline. The overfitting meter
  states whether the best result clears the 95% bar.

**Chart polish.** Ticks are even: years on the time axes, and 1/2/2.5/5 steps on the crisis
y axes. The strip's axis shows its actual min and max. The yield curve is measured, not
scaled, so its labels stay readable on phones.

**/research restyled.** The full dashboard now shares the story page's paper, ink and blue,
and its fonts: Newsreader headings, IBM Plex Sans text, IBM Plex Mono figures. The old cool
greys and navy became warm neutrals of the same lightness. Strategy, AGG and fund colours
match the story page. The header has the same masthead and a "← Story" link. Expert readers
get it without the scroll reveal.

**Checks.** `tsc`, `next build`, the 137 Python tests, and a Playwright walkthrough of Plain
mode (animations caught mid-flight and at rest), Expert mode (no reveal classes, tables
open), phones (390 px) and /research. No console errors and no horizontal overflow.

## Batch 3 — accessibility, speed, share image, dark /research

**Dark mode for /research.** The dashboard now has the same theme button as the story page.
It follows the system setting until the reader picks a theme, and that choice is saved for
both pages.

- Colours are `light-dark()` pairs on warm neutrals. Chart colours are CSS variables, so
  Recharts lines, the heat map and the fund colours switch with the page.
- The navy bands stay dark in both themes, so their rules keep single light-mode values.
- Tooltips, selection and focus rings are themed too.
- On narrow phones the "← Story" link shrinks to its arrow.

**Share image.** `app/opengraph-image.tsx` draws a 1200×630 editorial card: the masthead,
the plain headline, three proof figures, the growth of $10,000 (the rule, the bond market
and short bonds) and a byline. Every number comes from the site data, so the card follows
the data when it is refreshed. The fonts (Newsreader, IBM Plex Sans and Mono) are bundled as
WOFF files in `assets/og-fonts/` with their OFL licences.

**Speed.**

- Each story chapter is its own `<Suspense>` boundary, so React hydrates chapter by chapter
  and the main thread gets breaks in between.
- Recharts charts mount only when they come within 600 px of the screen (`NearView`).
- /research rounds its inline data to six significant figures and drops three series it
  never draws.

| Lighthouse (mobile, simulated) | Before | After |
|---|---|---|
| Story page: performance | 63 | 72 |
| Story page: total blocking time | 1,130 ms | 390 ms |
| /research: performance | 45 | 56 |
| /research: total blocking time | 3,100 ms | 610 ms |

Lighthouse's simulated largest paint (5.0 s and 6.6 s) assumes a slow phone on 4G. On this
machine the measured value is about 0.25 s. /research stays the heaviest page because it
carries 22 years of daily data inline (about 360 KB compressed).

**Accessibility.**

- axe-core reports no violations on the story page (light and dark, Plain and Expert) or on
  /research (light and dark). Lighthouse accessibility is 100 on both pages.
- Charts with controls inside are groups, not images. Toggle buttons report
  `aria-pressed`, and their spoken names start with their visible text.
- Scrollable tables and the glossary can be reached with the keyboard. The heat-map cells
  and the year bars have spoken labels.
- Secondary text in light mode is at least 4.7:1 against the paper.
- Every focus stop shows a visible ring.
- The strip of 19 possible trading days now has a "Try each trading day" slider. The dots
  were too small to tap reliably; they still respond to the mouse.
- With reduced motion turned on, no animation runs.

**Checks.** `tsc`, `next build`, the 137 Python tests, axe on every theme and mode, a
keyboard walk through both pages, a link check (no broken anchors, every internal route
returns 200), and the Playwright walkthroughs from batch 2 plus /research in dark mode. None
of them logged console errors or overflowed horizontally.

## About the author

The story page now ends with an About block (`#about`) instead of a one-line footer: name,
degree and university, one sentence on what was built, the skills list from
`content/site.ts`, and links to LinkedIn, GitHub and the source code. The disclaimer and data
date sit below it. The block passes axe in light and dark and fits a 390 px phone.

## Still to do

Nothing planned. The CV link in `content/site.ts` (`person.cv`) is ready for a URL if one is
added later.
