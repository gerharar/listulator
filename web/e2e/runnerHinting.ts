import { test } from '@playwright/test'

/**
 * The Linux runner's Chromium hints glyph advances and ascents to whole pixels, so a label counted in whole characters is up to a few pixels wider or narrower than the
 * same label on the Mac and on Windows, where the engine lays text out in fractions (CI run 50888329883, BL-226). A spec that reads where a bar starts or ends beside such
 * a label, or where a triangle sits against a hinted cap height, takes the allowance here; every other engine and platform keeps the strict figure.
 * Dropping `--font-render-hinting=none` from the Chromium project was the alternative: it removed these seven and broke 27 pixel specs the other way (run 50910873300).
 */
export const hintedByRunner = () => process.platform === 'linux' && test.info().project.name === 'chromium'

/** The allowance, in px, for a column edge that moves with a label's hinted width: under one character, so a column of two edges is still one column. */
export const HINTED_COLUMN_SLACK = 4

/** The allowance for an ink middle against a cap middle: the runner's hinted ascent read 0.88 where the Mac reads 0.5 or less. */
export const HINTED_INK_SLACK = 1
