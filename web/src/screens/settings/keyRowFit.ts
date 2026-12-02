/**
 * How an API-key row lays out under eX-Zed. The key field is as long as the longest key (the owner at Checkpoint H, 2026-12-02, his choice b: Comic Vine's 40 characters), one width in every row,
 * and may shrink to `field.min` when the column is short. The field comes first: when it and the status chip do not both fit, the chip wraps under [Test] (design's D63, 57.10b) and the field takes the
 * room left on the line, up to its length. Worked out from the parts' own widths (`others`: the name column, How? and [Test]; `chip`), not from what the browser laid out, which depends on what this
 * decides. Half a pixel is forgiven (widths are measured at a fractional scale); the field is a whole number of pixels.
 */
export function keyRowLayout(
  others: readonly number[],
  chip: number,
  gap: number,
  available: number,
  field: { min: number; max: number },
): { wrapped: boolean; field: number } {
  const fixed = others.reduce((sum, width) => sum + width, 0) + gap * others.length
  const withChip = fixed + field.max + gap + chip

  if (withChip <= available + 0.5) return { wrapped: false, field: field.max }

  return { wrapped: true, field: Math.max(field.min, Math.min(field.max, Math.floor(available - fixed))) }
}
