import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { idFromRequest, wasChangedSinceSaved } from '@/lib/patients/request-id'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { readJson } from '@/lib/validation'
import { prescriptionClosed, prescriptionError } from './errors'
import { patientContact } from './prescription-rules'
import { readPrescription } from './request-body'
import { findPatientOf, readStore, refuseForeignMedicine, writeStore } from './store'

export const dynamic = 'force-dynamic'

/**
 * GET /api/prescriptions
 * Fetch prescriptions with optional filters
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const cookieStore = await cookies()
    const searchParams = request.nextUrl.searchParams

    const clinicContext = await resolveClinicContext({
      requestedClinicId: searchParams.get('clinicId'),
      cookieStore,
    })

    if ('error' in clinicContext) {
      return NextResponse.json(
        { error: clinicContext.error.message },
        { status: clinicContext.error.status }
      )
    }

    const { clinicId, userId } = clinicContext
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'prescriptions.view')
    if (forbidden) return forbidden

    const data = await readStore().listPrescriptions(clinicId, {
      patientId: searchParams.get('patientId'),
      treatmentId: searchParams.get('treatmentId'),
      status: searchParams.get('status'),
      startDate: searchParams.get('startDate'),
      endDate: searchParams.get('endDate'),
    })
    return NextResponse.json({ data })
  } catch (error) {
    console.error('[Prescriptions] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * POST /api/prescriptions
 * Create a new prescription with items
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const cookieStore = await cookies()
    const bodyResult = await readJson(request)
    if ('error' in bodyResult) {
      return bodyResult.error
    }
    const body = bodyResult.data as { clinic_id?: string; request_id?: unknown } | null

    const clinicContext = await resolveClinicContext({
      requestedClinicId: body?.clinic_id,
      cookieStore,
    })

    if ('error' in clinicContext) {
      return NextResponse.json(
        { error: clinicContext.error.message },
        { status: clinicContext.error.status }
      )
    }

    const { clinicId, userId } = clinicContext
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'prescriptions.create')
    if (forbidden) return forbidden

    const prescription = readPrescription(body)
    if ('invalid' in prescription) return prescription.invalid
    const { items, ...fields } = prescription.data

    const store = writeStore()
    const relation = await findPatientOf(fields, clinicId, store)
    if ('invalid' in relation) return relation.invalid
    const foreignMedicine = await refuseForeignMedicine(items, clinicId)
    if (foreignMedicine) return foreignMedicine

    // The same form sent again is the same prescription, with what it says now
    const id = idFromRequest(clinicId, body?.request_id)
    const sentBefore = await store.findClinicRow('prescriptions', id, clinicId)
    if (sentBefore) {
      if (sentBefore.status === 'cancelled') return prescriptionClosed()
      if (sentBefore.pdf_generated_at || wasChangedSinceSaved(sentBefore)) {
        return prescriptionError(409, 'already_saved', 'This form was saved before, and the prescription was changed or printed since')
      }
      // With both dates the same, a third try still finds it the way this form left it
      const now = new Date().toISOString()
      await store.updatePrescription(id, { ...fields, created_at: now, updated_at: now }, items)
      return NextResponse.json({ data: await store.getPrescription(id, clinicId) }, { status: 201 })
    }

    const saved = await store.createPrescription({ ...fields, id, clinic_id: clinicId, created_by: userId }, items)
    return NextResponse.json({ data: { ...saved, patient: patientContact(relation.patient) } }, { status: 201 })
  } catch (error) {
    console.error('[Prescriptions] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
