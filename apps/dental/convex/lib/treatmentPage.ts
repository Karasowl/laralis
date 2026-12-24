import { createTreatmentListPage, type TreatmentListFilters } from '../treatmentList'

type Row = Record<string, unknown>

export interface TreatmentPageRequest
  extends Omit<TreatmentListFilters, 'matchingPatientIds' | 'matchingServiceIds'> {
  page: number
  pageSize: number
}

/**
 * A page of the treatment list with its totals. The Convex query uses it when the clinic fits in one
 * read and the Next.js server when it does not, so both always give the same numbers.
 */
export function buildTreatmentPage(params: {
  request: TreatmentPageRequest
  treatments: Row[]
  patients: Row[]
  services: Row[]
  truncated: boolean
}) {
  const { page, pageSize, ...filters } = params.request
  const search = plainText(filters.search?.trim() ?? '')
  const idsMatching = (rows: Row[], text: (row: Row) => string) =>
    search
      ? rows
          .filter((row) => plainText(text(row)).includes(search))
          .flatMap((row) => [row.id, row.legacyId].filter(Boolean).map(String))
      : undefined

  return createTreatmentListPage({
    rows: params.treatments,
    page,
    pageSize,
    truncated: params.truncated,
    filters: {
      ...filters,
      matchingPatientIds: idsMatching(
        params.patients,
        (row) => `${String(row.first_name ?? '')} ${String(row.last_name ?? '')}`
      ),
      matchingServiceIds: idsMatching(params.services, (row) => String(row.name ?? '')),
    },
  })
}

/** Without accents or capitals: on a phone people type "garcia" to look for García. */
function plainText(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}
