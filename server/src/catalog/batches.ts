/**
 * Rows in batches, for any statement that takes a list of ids or rows: SQLite refuses one binding more than 32,766 values, and a longer one is slower
 * per row through the desktop's SQL plugin (DECISIONS "15.0", BL-049). A caller whose rows are wide or whose statements were measured passes its own size.
 */
export function batches<T>(rows: readonly T[], size = 500): T[][] {
  const result: T[][] = []
  for (let start = 0; start < rows.length; start += size) result.push(rows.slice(start, start + size))
  return result
}
