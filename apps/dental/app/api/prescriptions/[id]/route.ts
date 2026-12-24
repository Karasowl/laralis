import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { findChanged } from '@/lib/patients/changed-meanwhile'
import { readJson } from '@/lib/validation'
import { prescriptionClosed, prescriptionError, prescriptionNotFound } from '../errors'
import { endsBeforeItStarts } from '../prescription-rules'
import { areSameItems, readPrescriptionChanges, validUntilBeforeDate } from '../request-body'
import { findPatientOf, readStore, refuseForeignMedicine, writeStore } from '../store'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ id: string }>
}

/**
 * GET /api/prescriptions/[id]
 * Fetch a single prescription with items
 */
export async function GET(
  request: NextRequest,
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const cookieStore = await cookies()
    const searchParams = request.nextUrl.searchParams
    const { id } = await params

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

    const data = await readStore().getPrescription(id, clinicId)
    return data ? NextResponse.json({ data }) : prescriptionNotFound()
  } catch (error) {
    console.error('[Prescriptions] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * PUT /api/prescriptions/[id]
 * Update a prescription. Only what comes in the request changes
 */
export async function PUT(
  request: NextRequest,
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const cookieStore = await cookies()
    const bodyResult = await readJson(request)
    if ('error' in bodyResult) {
      return bodyResult.error
    }
    const body = bodyResult.data as { clinic_id?: string } | null
    const { id } = await params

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
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'prescriptions.edit')
    if (forbidden) return forbidden

    const read = readPrescriptionChanges(body)
    if ('invalid' in read) return read.invalid
    const { items, seen = [], ...changes } = read.data

    // Cancelling has its own permission, also when it comes through here
    if (changes.status === 'cancelled') {
      const cannotCancel = await forbiddenIfMissingPermission(userId, clinicId, 'prescriptions.delete')
      if (cannotCancel) return cannotCancel
    }

    const store = writeStore()
    const current = await store.findClinicRow('prescriptions', id, clinicId)
    if (!current) return prescriptionNotFound()
    if (current.status === 'cancelled') return prescriptionClosed()

    // The medicines are saved as a whole list. From an old one, it would bring back the doses that somebody corrected
    const seenItems = seen.flatMap((known) => (items && known.items ? [known.items] : []))
    const savedItems = seenItems.length > 0 ? (await store.getPrescription(id, clinicId))?.items ?? [] : []
    const changedItems = seenItems.length > 0 && ![...seenItems, items ?? []].some((list) => areSameItems(savedItems, list))
    const changed = {
      ...findChanged(current, seen.map(({ items: _, ...texts }) => texts), changes),
      ...(changedItems && { items: savedItems }),
    }
    if (Object.keys(changed).length > 0) {
      const data = await store.getPrescription(id, clinicId)
      return prescriptionError(409, 'changed_meanwhile', 'It was changed after it was opened', { changed, data })
    }

    const changesPatient = changes.patient_id !== undefined && changes.patient_id !== current.patient_id
    // The treatment it had is of the previous patient
    if (changesPatient && changes.treatment_id === undefined) changes.treatment_id = null
    const next = { ...current, ...changes }

    if (changesPatient || (changes.treatment_id && changes.treatment_id !== current.treatment_id)) {
      const relation = await findPatientOf(next, clinicId, store)
      if ('invalid' in relation) return relation.invalid
    }

    const changesDates = changes.prescription_date !== undefined || changes.valid_until !== undefined
    if (changesDates && endsBeforeItStarts(next)) return validUntilBeforeDate()
    const foreignMedicine = await refuseForeignMedicine(items, clinicId)
    if (foreignMedicine) return foreignMedicine

    await store.updatePrescription(id, changes, items)
    return NextResponse.json({ data: await store.getPrescription(id, clinicId) })
  } catch (error) {
    console.error('[Prescriptions] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * DELETE /api/prescriptions/[id]
 * Cancel a prescription. The row stays for the record
 */
export async function DELETE(
  request: NextRequest,
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const cookieStore = await cookies()
    const searchParams = request.nextUrl.searchParams
    const { id } = await params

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
    const forbidden = await forbiddenIfMissingPermission(userId, clinicId, 'prescriptions.delete')
    if (forbidden) return forbidden

    const store = writeStore()
    const current = await store.findClinicRow('prescriptions', id, clinicId)
    if (!current) return prescriptionNotFound()
    if (current.status !== 'cancelled') await store.updatePrescription(id, { status: 'cancelled' })

    return NextResponse.json({ message: 'Prescription cancelled successfully' })
  } catch (error) {
    console.error('[Prescriptions] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
