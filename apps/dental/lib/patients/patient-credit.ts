import { makeFunctionReference } from 'convex/server'
import type { CreditKind, CreditMovement } from '@/lib/calc/treatment-money'
import { getConvexBridgeSecret, getConvexHttpClient } from '@/lib/convex/client'
import { withPreviousFunction } from '@/lib/convex/deployed'
import { encodeConvexValue, prepareConvexRow } from '@/lib/convex/legacy'
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic, patchConvexDocumentByLegacyId } from '@/lib/convex/server'

type Row = Record<string, unknown>

/** A row of patient_credits. What a patient has in favor is what these add up to */
export interface CreditRow {
  id: string
  clinic_id: string
  patient_id: string
  /** Empty when it is given back from the record of the patient */
  treatment_id: string | null
  /** With its sign: positive comes into the credit, negative leaves it */
  amount_cents: number
  kind: CreditKind
  /** Why it was given back */
  note: string | null
  created_by: string
  created_at: string
}

/** One movement as the screen shows it. The treatment is null when it is not there anymore, or there was none */
export interface PatientCreditMovement extends Pick<CreditRow, 'id' | 'amount_cents' | 'kind' | 'note' | 'created_at'> {
  treatment: { date: string; service: string | null } | null
}

/** What a patient has in favor, and the movements that add up to it, the newest first */
export interface PatientCredit {
  balance_cents: number
  movements: PatientCreditMovement[]
}

interface CreditOrigin extends Pick<CreditRow, 'clinic_id' | 'patient_id' | 'treatment_id' | 'created_by'> {
  note?: string | null
  idOf: (index: number) => string
}

export function toCreditRows(credits: CreditMovement[], { idOf, note, ...origin }: CreditOrigin): CreditRow[] {
  const now = Date.now()
  return credits.map(({ kind, cents }, index) => ({
    id: idOf(index),
    ...origin,
    amount_cents: cents,
    kind,
    note: kind === 'returned' ? note ?? null : null,
    // One after the other, so they are read in the order they happened
    created_at: new Date(now + index).toISOString(),
  }))
}

/** Every movement of the credit of a patient, the newest first */
export async function listPatientCredit(clinicId: string, patientId: string): Promise<CreditRow[]> {
  const rows = await listConvexDocumentsByClinic('patient_credits', clinicId) as CreditRow[]
  return rows
    .filter((row) => row.patient_id === patientId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}

/** A request that names itself gives its movements the same ids each time, so this tells whether it was already saved */
export async function isCreditStored(clinicId: string, id: string): Promise<boolean> {
  const row = await getConvexDocumentByLegacyId('patient_credits', id) as Row | null
  return row?.clinic_id === clinicId
}

/** What the money of a treatment is worked out from. When one of these changes, what was worked out is old */
const WORKED_OUT_FROM = [
  'patient_id', 'status', 'is_refunded', 'price_cents', 'amount_paid_cents', 'pending_balance_cents',
  'credit_used_cents', 'credit_left_cents',
]

interface MoneyToStore {
  clinicId: string
  /** `read` is the treatment that the change was worked out from */
  treatment?: { read: Row; changes: Row }
  credits?: CreditRow[]
}

export type StoredMoney =
  | { result: 'saved'; creditCents: number }
  /** It was already saved */
  | { result: 'repeated' }
  /** Somebody else changed the treatment meanwhile, and nothing was saved */
  | { result: 'changed' }
  /** The patient does not have that much in favor, and nothing was saved */
  | { result: 'not_enough'; creditCents: number }

const applyRef = makeFunctionReference<'mutation', Row, StoredMoney>('treatmentMoney:apply')

/** Saves the treatment and the credit of its patient together, or nothing at all. See convex/treatmentMoney.ts */
export function storeMoney({ clinicId, treatment, credits = [] }: MoneyToStore): Promise<StoredMoney> {
  const id = String(treatment?.read.id ?? treatment?.read.legacyId)
  const store = () => getConvexHttpClient().mutation(applyRef, {
    secret: getConvexBridgeSecret(),
    clinicId,
    ...(treatment && {
      treatment: {
        id,
        expected: Object.fromEntries(WORKED_OUT_FROM.map((field) => [field, treatment.read[field] ?? null])),
        changes: encodeConvexValue(treatment.changes),
      },
    }),
    movements: credits.map((credit) => prepareConvexRow({ ...credit }, 'patient_credits', credit.id)),
  })
  if (!treatment || credits.length > 0) return store()

  // Charging and scheduling go on while the deployment does not have the new function
  return withPreviousFunction<StoredMoney>('treatmentMoney:apply', store, async () => {
    await patchConvexDocumentByLegacyId('treatments', id, treatment.changes)
    return { result: 'saved', creditCents: 0 }
  })
}
