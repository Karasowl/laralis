/** More rows than these do not come or go at once because of what other people do */
const FEW_ROWS = 10;

/**
 * True when the rows are others because of a filter outside the table. Saving or deleting changes one row,
 * and a list that is read again brings new objects, while a filter leaves out some of the ones there were.
 */
export function isOtherSelection<T extends { id?: string | number }>(before: T[], after: T[]): boolean {
  const keyOf = (row: T) => row.id ?? row;
  const known = new Map(before.map((row) => [keyOf(row), row]));
  const kept = after.filter((row) => known.has(keyOf(row)));
  const changed = before.length + after.length - 2 * kept.length;
  return changed > FEW_ROWS || (changed > 1 && kept.every((row) => known.get(keyOf(row)) === row));
}
