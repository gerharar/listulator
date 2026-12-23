/**
 * The list's add row in eX-Zed (design's D74.3, the owner's question B at Checkpoint H, 2026-12-02). Its face is 16px a character, so at a 1080px window Title had nothing left in Russian
 * and German. Measured, never by a window width:
 *  - `one`: one line as drawn, while Title keeps at least `TITLE_LEAST` (its field's box), Add counted at its widest label;
 *  - `two`: Title alone on line 1, the row's full width; Year, Minutes, Group, Type / Medium (or Platform) and Add on line 2, Add at its right end. Group and Type / Medium grow to their longest
 *    option (Group at most 320px), so their lists are field-wide, and give room back (never under 96px) when line 2 cannot hold them grown, so line 2 stays one line; their lists are then
 *    find 3's wider ones. Design drew a third step with today's widths for that case; they overflow line 2 by 12px in German at 1080, and with Add at its widest label the grown step would
 *    only be reached in a band some 50px wide, so the two are one step whose fields shrink (an engineering call, DECISIONS 2026-12-02).
 */
export type AddRowFit = 'one' | 'two'

export const TITLE_LEAST = 240

/** One line if it keeps Title its 240px; `fits(step)` is asked of the real row, drawn in that step. */
export function chooseAddRowFit(fits: (fit: AddRowFit) => boolean): AddRowFit {
  return fits('one') ? 'one' : 'two'
}
