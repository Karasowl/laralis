/**
 * How a patient reached the clinic. Pure functions shared by the API, the form and Lara.
 */

export const ACQUISITION_TYPES = ['campaign', 'referral', 'organic', 'direct'] as const

export type AcquisitionType = (typeof ACQUISITION_TYPES)[number]

/** The detail each type keeps. "direct" has none */
const DETAIL_FIELD = {
  campaign: 'campaign_id',
  referral: 'referred_by_patient_id',
  organic: 'platform_id',
} as const

type DetailType = keyof typeof DETAIL_FIELD

const DETAIL_TYPES = Object.keys(DETAIL_FIELD) as DetailType[]

export interface AcquisitionFields {
  acquisition_type?: string | null
  campaign_id?: string | null
  referred_by_patient_id?: string | null
  platform_id?: string | null
}

export const NO_ORIGIN: AcquisitionFields = {
  acquisition_type: null,
  campaign_id: null,
  referred_by_patient_id: null,
  platform_id: null,
}

export function isAcquisitionType(value: unknown): value is AcquisitionType {
  return ACQUISITION_TYPES.includes(value as AcquisitionType)
}

/**
 * Type of a stored patient. Records saved before acquisition_type existed are read from
 * their detail. null means nobody recorded it, which is not the same as "direct".
 */
export function resolveAcquisitionType(patient: AcquisitionFields): AcquisitionType | null {
  if (isAcquisitionType(patient.acquisition_type)) return patient.acquisition_type
  return DETAIL_TYPES.find((type) => Boolean(patient[DETAIL_FIELD[type]])) ?? null
}

/**
 * Fields to write from a request body.
 * - With a type: keeps its detail and clears the others.
 * - With null as the type and no details: the origin is taken away. An empty text is not that,
 *   it is what a form sends for a field that nobody touched.
 * - Without one (older clients): saves the details received and never clears anything.
 *   Two details at once are ambiguous, so no type is inferred.
 */
export function buildAcquisitionUpdate(body: AcquisitionFields): AcquisitionFields {
  const type = body.acquisition_type
  const details = DETAIL_TYPES.filter((item) => Boolean(body[DETAIL_FIELD[item]]))

  if (type === null && details.length === 0) return NO_ORIGIN

  if (type) {
    // An invalid value goes through so the schema rejects the request
    if (!isAcquisitionType(type)) return { acquisition_type: type }
    const update: AcquisitionFields = { acquisition_type: type }
    for (const item of DETAIL_TYPES) {
      const field = DETAIL_FIELD[item]
      update[field] = item === type ? body[field] || null : null
    }
    return update
  }

  const update: AcquisitionFields = {}
  for (const item of details) update[DETAIL_FIELD[item]] = body[DETAIL_FIELD[item]]
  if (details.length === 1) update.acquisition_type = details[0]
  return update
}
