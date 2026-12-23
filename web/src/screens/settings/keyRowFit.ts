/**
 * How an API-key row lays out under eX-Zed. The key field is UP TO the longest key (the owner at Checkpoint H, 2026-12-02: Comic Vine's 40 characters), one width in every row, and shrinks so that
 * [Test] and the status chip stay on the row; only when even `field.min` leaves the chip no room does it wrap under [Test] (design's D63, 57.10b), the field then at its shortest. Worked out from the
 * parts' own widths (`others`: the name column, How? and [Test]; `chip`), not from what the browser laid out, which depends on what this decides. Half a pixel is forgiven (widths are measured at a
 * fractional scale); the field is a whole number of pixels.
 */
export function keyRowLayout(
  others: readonly number[],
  chip: number,
  gap: number,
  available: number,
  field: { min: number; max: number },
): { wrapped: boolean; field: number } {
  const fixed = others.reduce((sum, width) => sum + width, 0) + gap * (others.length + 1) + chip
  const room = available - fixed

  if (room + 0.5 < field.min) return { wrapped: true, field: field.min }

  return { wrapped: false, field: Math.max(field.min, Math.min(field.max, Math.floor(room))) }
}
