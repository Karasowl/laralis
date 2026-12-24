export type TreatmentRow = Record<string, any>

/** The treatment as the screens know it, without what Convex adds for itself */
export function withoutConvexFields(treatment: TreatmentRow): TreatmentRow {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...row } = treatment
  return row
}
