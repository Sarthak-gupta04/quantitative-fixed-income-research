# Phase 6: the story and the technical report

The Plain/Expert switch at the top of the page is replaced by two pages.

| Address | For | What it shows |
|---|---|---|
| `/` | everyone | The plain-English story, animated and interactive. |
| `/technical` | readers who work in finance | The same chapters at the expert level: exact figures, the rule as formulas, the statistical tests, open tables, and no motion. Ordered like a paper, with an abstract and contents. |
| `/technical/appendix` | anyone checking the work | The original research dashboard, with every saved table and diagnostic. |

## Why

- **Visitors missed the switch.** A small toggle at the top was easy to miss, so
  quant readers could leave without seeing the detail they came for.
- **Each audience gets its own link.** A recruiter can be sent `/` and a quant
  forum `/technical`.
- **Smaller pages.** Each passage used to be sent in both versions and hidden
  with CSS. Each page now renders only its own level.

## How it works

- **The page sets the reading level.** `ModeProvider` (in
  `components/site/ui.tsx`) sets it; there is no stored preference.
  - The server renders the right version of every passage, so tables are
    already open in the report's HTML.
  - `<html data-mode>` mirrors the level, set before the first paint, for the
    CSS that controls motion and the `.only-plain` / `.only-expert` blocks.
- **The report reuses the story's chapter components.** Every figure comes from
  the same saved research output and the same checked claims, so the two pages
  cannot disagree.
  - `components/site/Technical.tsx` holds the report's order, numbering, section
    titles, abstract and contents.
  - The report leaves out the teaching pieces: the 2022 guess, the game and the
    yield-curve explainer.
- **"Go deeper" links.** Each story chapter that the report covers ends with a
  link to its section (`/technical#worth`, and so on). Charts above the target
  mount after the browser's jump and push it down, so the report settles on the
  target again unless the reader has started scrolling.
- **Old links still work.**
  - `/?mode=expert` redirects to `/technical` (307).
  - `/research` redirects to `/technical/appendix` (308). See `next.config.ts`.

## Fix found on the way

- **The appendix scrolled sideways on phones.** Screen-reader-only labels inside
  its scrolling tables are absolutely positioned. Their scroll boxes were not
  positioned, so the labels escaped them and widened the page to 751 px at a
  390 px viewport.
- **Fix:** the scroll boxes are now `position: relative`, in
  `app/research-editorial.css`.

## Checks

- **Tests:** 150 Python tests pass. Type-checking and the production build are
  clean.
- **Accessibility:** axe finds 0 violations on `/` and `/technical`, in light
  and dark.
- **Browser:**
  - No console errors on any of the three pages.
  - Nothing is wider than the screen at 390 px.
  - The story shows 11 "Go deeper" links and its tables start closed.
  - The report's 8 tables are open.
  - A "Go deeper" link lands on the section heading.
