/**
 * The list toolbar's ladder in eX-Zed (design's D71, 2026-11-30). Its face is 16px per character, so with its words the toolbar is longer than the 1080 window's body in en, ru and de;
 * Quantum's proportional face fits and never climbs. Each step is taken only when the one before is not enough:
 *  - `words`: as drawn, the filter field 250px;
 *  - `field`: the field shrinks, by what is missing and no further than 160px, the words stay;
 *  - `icons`: the field is at 160px and Hide Done and Collapse / Expand drop their words, both at once (the word is their tooltip and accessible name);
 *  - `short`: the count drops "shown" ("12 of 120") and takes a slot no wider than that needs (X-062).
 * If even that does not fit, the right-hand group wraps to the next line as one block (CSS, not here).
 */
export type ToolbarFit = 'words' | 'field' | 'icons' | 'short'

/** The filter field's width at rest, and the least it is ever drawn at (D71: never under 160). */
export const FIELD_MOST = 250
export const FIELD_LEAST = 160

export interface ToolbarFitChoice {
  fit: ToolbarFit
  /** The field's width, px. */
  field: number
}

/**
 * Picks the first step that fits. `fits(fit)` says whether the toolbar is one line in that step, `slack()` how many px are left over in the step asked about last (called once, after `field`
 * fits). Measured by the caller, so a different word in another language, or one more facet, moves the steps by itself: no window width is written here.
 */
export function chooseToolbarFit({ fits, slack }: { fits: (fit: ToolbarFit) => boolean; slack: () => number }): ToolbarFitChoice {
  if (fits('words')) return { fit: 'words', field: FIELD_MOST }
  if (fits('field')) return { fit: 'field', field: Math.min(FIELD_MOST, FIELD_LEAST + Math.max(0, Math.floor(slack()))) }
  if (fits('icons')) return { fit: 'icons', field: FIELD_LEAST }
  fits('short')

  return { fit: 'short', field: FIELD_LEAST }
}
