/**
 * Lab and specialists that were paid and are not in the expenses.
 *
 * GET  ?from&to or ?treatment_id (one or more)
 * POST { items: [{ treatment_id, supply_id, amount_cents }] } writes one expense for each
 */
import { NextResponse } from 'next/server'
import { getTranslations } from 'next-intl/server'
import { isAnotherClinic, permissionError, unexpectedError } from '@/app/api/assets/clinic-error'
import { withPermission } from '@/lib/middleware/with-permission'
import { userHasPermission } from '@/lib/permissions'
import { readJson } from '@/lib/validation'
import { listPendingOutsideWork, outsidePaymentsSchema, saveOutsidePayments } from './outside-expenses'

export const dynamic = 'force-dynamic'

export const GET = withPermission('expenses.view', async (request, { clinicId, userId }) => {
  try {
    const params = request.nextUrl.searchParams
    const items = await listPendingOutsideWork(clinicId, {
      treatmentIds: params.getAll('treatment_id'),
      from: params.get('from'),
      to: params.get('to'),
      seesPatients: await userHasPermission(userId, clinicId, 'patients.view'),
    })
    return NextResponse.json({
      data: { items, total_cents: items.reduce((sum, { missing_cents }) => sum + missing_cents, 0) },
    })
  } catch (error) {
    console.error('[expenses/outside-work] Could not read what is missing:', error)
    return unexpectedError()
  }
})

export const POST = withPermission('expenses.create', async (request, { clinicId }) => {
  try {
    if (isAnotherClinic(request.nextUrl.searchParams.get('clinicId'), clinicId)) return await permissionError()
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = outsidePaymentsSchema.safeParse(body.data)
    if (!parsed.success) {
      const t = await getTranslations()
      return NextResponse.json({ error: t('expenses.validation.invalidData'), details: parsed.error.flatten() }, { status: 400 })
    }
    return NextResponse.json({ data: await saveOutsidePayments(clinicId, parsed.data.items) }, { status: 201 })
  } catch (error) {
    console.error('[expenses/outside-work] Could not save the payments:', error)
    return unexpectedError()
  }
})
