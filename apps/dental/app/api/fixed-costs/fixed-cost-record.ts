export type ImportedRecord = Record<string, any>;

/** A fixed cost as the screens expect it. The amount is always a number, so it can be added up. */
export function normalizeFixedCostRecord(row: ImportedRecord): ImportedRecord {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...cost } = row;
  return { ...cost, amount_cents: Number(cost.amount_cents) || 0 };
}
