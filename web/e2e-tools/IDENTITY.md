# The identity tool

Shows that a change meant to leave a theme looking exactly as it did has done so. It takes a screenshot and a dump of every element (box, computed
colour, background, border, outline, shadow, opacity, filter, font, letter-spacing, `::before` / `::after` included) of every screen, in every skin of
every theme, in Chromium and WebKit, and later compares a fresh capture with an earlier one. Not part of `npm test`.

## Run it

Close `tauri dev` first: the tool boots its own app on a throw-away database and needs ports 5173 and 3001. Browsers do not launch in the Claude Code
sandbox, so run it outside it.

```bash
cd web
# 1. Take a baseline at a commit you trust. The label is yours: the short commit id is a good one.
IDENTITY_MODE=capture IDENTITY_BASELINE=b475e5d npm run identity
# 2. After a change: the same screens again, every difference listed. No difference means every test passes.
IDENTITY_MODE=compare IDENTITY_BASELINE=b475e5d npm run identity
```

Two baselines matter for eX-Zed (Phase 49): `x003`, the Quantum screens as they are with the theme built (compare Quantum against it with
`IDENTITY_THEME=quantum`), and `exzed-x003`, eX-Zed's own 26 screens x 6 skins x 2 engines, which the later eX-Zed phases (X-006, X-007) compare
against so each shows only its intended differences (`IDENTITY_MODE=compare IDENTITY_BASELINE=exzed-x003 IDENTITY_THEME=exzed npm run identity`).
A compare straight after a capture is zero, for both.

`exzed-x003` was captured at 49.14 and **re-captured on 2026-11-12, after Phase 50 (X-006) and the owner's look** (Checkpoint F): it now holds eX-Zed with its art, the Spectrum border, the Settings row, the picker's scene and tile plates, the category banners and the header's paper cells, the vault door and the Xen and Ikigai bridge tiles. A compare straight after it passes in full (314). X-007 compares against it, so each of its tasks shows only its intended differences; it is re-captured again only after the owner has looked at X-007. One slot (`exzed-1b / list`, Chromium) was captured a second time because the first capture, written during the 3-worker run, differed from every later render by 24 anti-aliased icon pixels. Glemt's wall was replaced afterwards (2026-11-12, design's rebuilt `grey-stones-wall.png`, now the same drawing as Focal's), and Glemt's (`exzed-1b`) 52 slots were re-captured the same day after the owner had looked at it (a capture of that skin alone, one worker); the full compare then passed (314). **From 51.1 (X-007, 2026-11-12) every eX-Zed slot differs from `exzed-x003` on purpose** (kickers are `lab`, so their colour and the border and outline colours that follow `currentColor` differ; disabled controls have a `not-allowed` cursor): X-007's tasks are reviewed per element against it, and it is re-captured once, at Checkpoint H of Phase 51, after the owner's look. Quantum's `x003` is never re-captured for this. **Re-captured at Checkpoint H, 2026-12-02** (on `5ccc110`, after the owner's look; 686 slots); the three compares in a row after it pass in full with the WebKit tolerance below. The baseline before it is kept as `exzed-x003-preH`.

From task 72.3 one baseline holds all three themes (`v3-72.3`: 25 skins); compare against it.

Narrow it with `IDENTITY_THEME=quantum`, `IDENTITY_STATE=list`, `--project=chromium`, `-g "dark-orange"`. Run `compare` straight after a `capture` once:
that is the check that the baseline is repeatable.

Captures live in `web/e2e-tools/baselines/<label>/<theme>/<skin>/<engine>/<state>.{png,json}` and are git-ignored (screenshots depend on the machine).
A failing comparison keeps the screenshot it saw in `baselines/_current/` to put beside the baseline.

## Reading a failure

Each line is one difference, by the last three steps of the element's path: `box` (its rectangle), `style` (a computed value, before -> after), `text`,
`added`, `removed`. The screenshot line says how many pixels differ and within which box. A change that moves nothing visible shows in the dump only;
one that only changes pixels (a gradient, an image) shows in the screenshot only.

## What does not fit a window (`fit`, H-049)

Not a comparison: no baseline. At the window size asked for, each screen's screenshot and a list of what does not fit (`identity/fit.ts`: sideways scrolling, things past the edge or
under one another, cut or vanished words, and how many lines and rows each thing takes). The screens are the captures' own and the ones in `identity/fitStates.ts` (long names, popovers over
them, the helper sheets). Run it at the narrow size and again at 1440x900, and read only what the narrow one has and the wide one has not (more lines, more rows, or a new finding):

```bash
IDENTITY_MODE=fit IDENTITY_SIZE=800x600 IDENTITY_FIT_OUT=/tmp/fit npm run identity
IDENTITY_MODE=fit IDENTITY_SIZE=1440x900 IDENTITY_FIT_OUT=/tmp/fit npm run identity
```

`IDENTITY_LANGUAGE=ru` or `de` drives the screens in that language; `fit` writes them to their own folder (`800x600-ru`). `-g "moebius / moebius-01 /"` runs
one skin. Subtract Quantum's findings at the same size as well, to see what a theme adds.

`IDENTITY_NO_NOTICE=1` measures eX-Zed with its narrow-window notice dismissed. A finding is a lead: look at the screenshot before believing it.

## Adding a theme, a skin or a screen

- A theme or a skin: an entry in `identity/themes.ts`: its skin keys, the preferences that select it (`seed`) and the preference its skin is stored under
  (`skinKey`: Quantum's `skin`, eX-Zed's `exzedSkin`). No state and no capture code changes. `identityThemes.guard.test.ts` (in `npm test`) keeps eX-Zed's
  and Moebius's lists equal to the app's skins.
  A theme that draws something by chance says `fixedRandom` (eX-Zed, Moebius), or no two captures of it match.
- A screen: an entry in `identity/states.ts`. One list for every theme, so a new screen is added once. A state only reads; one that has to write
  (a toast, a drag) makes a list of its own with `ownList` and removes it.
- Routine for a new theme: capture every existing theme at the commit before, add the theme, compare every existing theme (zero difference), then
  capture the new theme's own baseline.

## What it cannot see

- **Motion.** It runs with reduced motion on. With motion on, the same page rasterises some icon edges differently on every load (four loads, four
  different screenshots), so identical CSS would not give identical pixels. Keyframes are therefore not compared; their end states are.
- **Noise under load.** About one load in ten, a few icon edges still differ by a few levels. A failing comparison is repeated in a fresh page up to twice;
  a state that passes only on a repeat is reported as flaky. A real difference fails every time.
  Moebius's two bottom pieces of tape are one such speck in Chromium (about 60 pixels, the same dump; 3 shots in 60 of `hover-primary`).
- **WebKit's rounding.** WebKit draws the progress bar's dither (a `repeating-conic-gradient`) one or two levels off from one render to the next (`#d7`, 215, as 214).
  A screenshot that is not byte for byte its baseline is therefore compared pixel by pixel (`identity/pixels.ts`): it passes when no channel of any pixel is more than
  `PIXEL_TOLERANCE` (2) off **and the dump has no difference**. The dump holds every computed colour exactly, so a colour changed by even one level still fails. A picture
  that passes only by the tolerance carries a `tolerated` annotation in the report (pixels, the largest difference, where). Chromium has never needed it. (Checkpoint H, 2026-12-02.)
- **Network content.** Home's lists are the seed lists with fixed dates; the community library (Surprise Me's untracked lists: none; the List Vault's: `identity/library.ts`, ten lists in
  four categories, BL-182) and the Preview's search and expansion are answered with fixed data; the clock is fixed. A baseline taken before BL-182 holds the live library in its Vault
  slots: a compare against it shows a Vault difference that is not a change in the app. Anything not in `states.ts` is not looked at.
