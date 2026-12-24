import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { centsSchema } from '@/app/api/treatments/cents'
import { sumCredit } from '@/lib/calc/treatment-money'
import { resolveClinicContext } from '@/lib/clinic'
import { getConvexDocumentByLegacyId } from '@/lib/convex/server'
import {
  isCreditStored,
  listPatientCredit,
  storeMoney,
  toCreditRows,
  type PatientCredit,
  type PatientCreditMovement,
} from '@/lib/patients/patient-credit'
import { idFromRequest } from '@/lib/patients/request-id'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { readJson, validateSchema } from '@/lib/validation'
import { patientError, patientNotFound } from '../../errors'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: { id: string }
}

const returnSchema = z.object({
  clinic_id: z.string().optional(),
  amount_cents: centsSchema.refine((cents) => cents > 0, 'Amount must be positive'),
  /** What the person had on screen when giving it back */
  expected_balance_cents: centsSchema,
  /** The same each time it is sent, so it is not given back twice when an answer gets lost */
  request_id: z.string().optional(),
})

async function readTreatment(clinicId: string, id: string): Promise<PatientCreditMovement['treatment']> {
  const treatment = await getConvexDocumentByLegacyId('treatments', id) as Record<string, unknown> | null
  if (treatment?.clinic_id !== clinicId) return null
  const service = await getConvexDocumentByLegacyId('services', String(treatment.service_id)) as { name?: string } | null
  return { date: String(treatment.treatment_date), service: service?.name ?? null }
}

async function readCredit(clinicId: string, patientId: string): Promise<PatientCredit> {
  const rows = await listPatientCredit(clinicId, patientId)
  const ids = Array.from(new Set(rows.map((row) => row.treatment_id).filter((id): id is string => Boolean(id))))
  const treatments = new Map(await Promise.all(
    ids.map(async (id) => [id, await readTreatment(clinicId, id)] as const)
  ))
  return {
    balance_cents: sumCredit(rows),
    movements: rows.map(({ id, amount_cents, kind, note, created_at, treatment_id }) => ({
      id, amount_cents, kind, note, created_at, treatment: (treatment_id && treatments.get(treatment_id)) || null,
    })),
  }
}

/** GET /api/patients/[id]/credit: what the patient has in favor, and the movements that add up to it */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const clinicContext = await resolveClinicContext({
      requestedClinicId: request.nextUrl.searchParams.get('clinicId'),
      cookieStore: cookies(),
    })
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status })
    }
    const { clinicId, userId } = clinicContext
    // It is money of the treatments, and whoever may not see them sees none of it
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'treatments.view')
    if (forbidden) return forbidden

    return NextResponse.json({ data: await readCredit(clinicId, params.id) })
  } catch (error) {
    console.error('Unexpected error in GET /api/patients/[id]/credit:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** POST /api/patients/[id]/credit: gives back to the patient all or a part of what they have in favor */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const bodyResult = await readJson(request)
    if ('error' in bodyResult) return bodyResult.error
    const parsed = validateSchema(returnSchema, bodyResult.data)
    if ('error' in parsed) return parsed.error
    const { clinic_id, amount_cents, expected_balance_cents, request_id } = parsed.data as z.infer<typeof returnSchema>

    const clinicContext = await resolveClinicContext({ requestedClinicId: clinic_id, cookieStore: cookies() })
    if ('error' in clinicContext) {
      return NextResponse.json({ error: clinicContext.error.message }, { status: clinicContext.error.status })
    }
    const { clinicId, userId } = clinicContext
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'treatments.mark_paid')
    if (forbidden) return forbidden

    const patient = await getConvexDocumentByLegacyId('patients', params.id) as { clinic_id?: string } | null
    if (patient?.clinic_id !== clinicId) return patientNotFound()

    const id = idFromRequest(clinicId, request_id, params.id, amount_cents)
    const done = async () => NextResponse.json({ data: await readCredit(clinicId, params.id) })
    if (request_id && await isCreditStored(clinicId, id)) return done()

    const balanceCents = sumCredit(await listPatientCredit(clinicId, params.id))
    if (balanceCents !== expected_balance_cents) {
      return patientError(409, 'credit_changed', 'What the patient has in favor is not what is on screen anymore.', {
        credit_cents: balanceCents,
      })
    }

    const { result } = await storeMoney({
      clinicId,
      credits: toCreditRows([{ kind: 'returned', cents: -amount_cents }], {
        idOf: () => id,
        clinic_id: clinicId,
        patient_id: params.id,
        treatment_id: null,
        created_by: userId,
      }),
    })
    if (result === 'not_enough') {
      return patientError(409, 'not_enough_credit', 'The patient does not have that much in favor.', {
        credit_cents: sumCredit(await listPatientCredit(clinicId, params.id)),
      })
    }
    return done()
  } catch (error) {
    console.error('Unexpected error in POST /api/patients/[id]/credit:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
