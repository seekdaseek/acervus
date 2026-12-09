# Design notes

## What I studied, and what that did and did not show

I looked for public pages and demo videos of Sprouts (CLOCK IN, 1st place in its hackathon) and two other winning Seeker apps (Cue and Cashflow). The research was done with web search and page fetches, not by installing the apps. So:

- What the pages **did** state: Sprouts turns a habit into a garden that grows (a growth metaphor, not a table of numbers); its judging criteria were stickiness, UX, innovation, presentation. Cue is described as keeping "crypto invisible". Cashflow is described as gas-free.
- What the pages **did not** show: colors, type sizes, spacing, or screen-by-screen layouts. No page I could read gave pixel-level visuals, and I did not watch the demo videos frame by frame. I am not going to claim I copied a palette or layout from them, because I could not see one.

So the design below is **my reading of three stated principles**, applied to acervus. It is not a reproduction of anyone's screens.

## The three principles taken

1. **One metaphor the user can feel** (Sprouts: a garden grows). acervus means "heap". The heap is shown as a row of bars, one per period: filled amber = bought, hollow = skipped, faint = still to come. You see the stack grow and you see the skips, without reading a table.
2. **The crypto is invisible until it matters** (Cue). Hero number first (what you have), the rule in one sentence, the transaction link tucked below. Plan screen leads with the one decision (what, how much, ceiling), not with program names. The honest detail (the u64::MAX line, devnet "no swap") stays on screen, in About and in a banner, but not in the way.
3. **A reason to open it again** (stickiness criterion). The next run time, with a clock time for short periods, is always visible, and every decision carries a BUY / PULL / SKIP chip with its reason underneath, so History reads like a log of choices, not a bank statement.

## Before / after

Before (screenshots in `docs/screens/before/`): outlined cards with thin borders, same weight for every card, small-print rows, "weekly" wording in places, the heap number competing with a banner, History rows all the same (a BUY and a SKIP looked alike except for one word).

After (`docs/screens/after/`, emulator, same kind of state: one plan, one pulled period, one refused run): filled rounded cards with no outlines and small spaced section labels; one amber hero number per screen; the heap bars (filled amber = bought, hollow = skipped, faint = still to come); PULL / BUY / SKIP chips (amber, green, slate) on every decision; amber primary buttons and a tinted Revoke; the devnet banner shortened to two lines; "Next run" now shows a clock time when a period is shorter than a day.

Not done in this pass: the dark theme was not re-captured, and the widget was restyled in code but never placed on a screen, so there is no widget screenshot.

## Palette (the same in the widget)

| Role | Light | Dark |
|---|---|---|
| Surface (screen) | `#FFFFFF` | `#0B0D10` |
| Card fill | `#F4F1EA` | `#14171C` |
| Heap / accent | `#C98A1B` | `#E0A33A` |
| Buy | `#3DBE8B` | `#3DBE8B` |
| Skip | `#6B7785` | `#8A97A6` |
| Text | `#14171C` | `#F3F4F6` |

Amber is the only accent, because it is the heap: one color for "what you own", the rest is neutral. Buy green and skip slate appear only on chips and bars.

## Type and spacing

Hero number 40 pt bold. Section label 12 pt, uppercase, letter-spaced, muted. Body 15 pt. Cards 24 px radius, 20 px padding, 12 px gap. Buttons at least 52 px high.

## What stays plain on purpose

Banners for devnet and for failures stay explicit. A prettier screen must not hide "NO SWAP" on devnet or an error; judges and users should read those first.

## Widget

Same dark card as the app's dark mode, amber hero (heap size), CoinGecko attribution kept. Restyled in XML only (colors, radius, outline, letter-spaced title); not placed on a home screen, not seen on the Seeker.

## Second pass (dark-first, Heap as home)

Review of the first pass said it was not at winning level. Changes, all in the app and the server:

1. **Heap is the home screen** (first tab, opens on launch). One hero, "0.0163 SOL" under a small "Stacked" label, with average cost against SOL now and the difference in percent. Under it the key visual: 30 days of CoinGecko SOL price (`GET /api/chart`, `market_chart` hourly, thinned to about 120 points, cached 10 minutes), the ceiling as a dashed amber line, one dot per decision (filled green = bought, hollow slate = skipped), tap a dot to see the reason; tapping overlapping dots cycles through them. "Data provided by CoinGecko" (linked to https://www.coingecko.com) sits under the chart. The old bar row (which drew a stray "0" between bars) is gone.
2. **Devnet** is a small DEVNET chip in the header of every screen (tap it for one sentence), not a card. The enforcement text moved to About, "How the cap is enforced" (tap to open). Plan keeps one line: "Capped on-chain. Revoke any time."
3. **History**: a strip of four numbers on top (bought, skipped, spent, stacked), rows grouped by day (Today, Yesterday, dates), and an empty state that says what will appear and when the first run is.
4. **Copy**: "SOL: skipped this run" became "Skipped: SOL above your ceiling" or the real reason; devnet buys read "0.5 tUSD set aside" under a TEST BUY chip; "pull", "period amount" and "delegation" are gone from the main screens. A refused repeat pull is not counted as a skipped period and gets no dot on the chart (it still shows in History).
5. **Chrome**: dark surface #0B0D10 under the tab bar too, amber for the active tab, the stock blue Connect button replaced by the amber one.

Screenshots: `docs/screens/second-pass/`, dark and light, emulator (`emu-*`) and the Seeker (`seeker-*`, 1200x2670), with the same live plan.
Not done: the widget is still unseen on a home screen; one dot is shown where two decisions fall within minutes of each other (tap cycles).
