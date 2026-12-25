/**
 * The online booking settings of the current clinic: its public page, its rules and its services.
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  decodeConvexValue,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  patchConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { clinicActor } from '@/lib/security/clinic-actor'
import { applyAllOrNothing, rowFinder, toStoredRow } from '@/lib/snapshots'
import { readJson } from '@/lib/validation'
import { freeSlug, mergeConfig, normalizeSlug, planPublishedServices } from './booking-settings'

export const dynamic = 'force-dynamic'

const PUBLISHED = 'public_booking_services'
type Row = Record<string, unknown>

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const timeRangeSchema = z
  .object({ start: timeSchema, end: timeSchema })
  .refine(({ start, end }) => start < end, 'The day has to end after it starts')

const requestSchema = z.object({
  slug: z.string().max(100).nullable().optional(),
  service_ids: z.array(z.string()).optional(),
  booking_config: z.object({
    enabled: z.boolean(),
    allow_new_patients: z.boolean().optional(),
    require_phone: z.boolean().optional(),
    require_notes: z.boolean().optional(),
    max_advance_days: z.coerce.number().int().min(1).max(365).optional(),
    min_advance_hours: z.coerce.number().int().min(0).max(168).optional(),
    slot_duration_minutes: z.coerce.number().int().min(5).max(240).optional(),
    buffer_minutes: z.coerce.number().int().min(0).max(120).optional(),
    working_hours: z.record(z.string(), timeRangeSchema.nullable()).optional(),
    welcome_message: z.string().max(500).nullable().optional(),
    confirmation_message: z.string().max(500).nullable().optional(),
  }),
})

async function readBooking(clinicId: string) {
  const [clinic, services, published] = await Promise.all([
    getConvexDocumentByLegacyId('clinics', clinicId) as Promise<Row | null>,
    listConvexDocumentsByClinic('services', clinicId, 10_000) as Promise<Row[]>,
    listConvexDocumentsByClinic(PUBLISHED, clinicId, 10_000) as Promise<Row[]>,
  ])
  if (!clinic) throw new Error('Clinic not found')
  return {
    clinic: toStoredRow(clinic),
    services: services.map(toStoredRow).filter((service) => service.is_active !== false),
    published: published.map(toStoredRow),
  }
}

export async function GET() {
  try {
    const actor = await clinicActor('settings.view')
    if ('error' in actor) return actor.error
    const { clinic, services, published } = await readBooking(actor.clinicId)
    const available = new Set(services.map((service) => service.id))
    return NextResponse.json({
      data: {
        clinic: { id: clinic.id, name: clinic.name, slug: clinic.slug ?? null },
        booking_config: mergeConfig(decodeConvexValue(clinic.booking_config)),
        selected_service_ids: published
          .filter((row) => row.is_active === true && available.has(String(row.service_id)))
          .sort((left, right) => Number(left.display_order ?? 0) - Number(right.display_order ?? 0))
          .map((row) => row.service_id),
        services: services
          .map(({ id, name, description }) => ({ id, name, description: description ?? null }))
          .sort((left, right) => String(left.name ?? '').localeCompare(String(right.name ?? ''), 'es')),
      },
    })
  } catch (error) {
    console.error('[settings/booking][GET] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const actor = await clinicActor('settings.edit')
    if ('error' in actor) return actor.error
    const { clinicId } = actor
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = requestSchema.safeParse(body.data)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid settings', details: parsed.error.flatten() }, { status: 400 })
    }
    const { booking_config: changes, service_ids: wanted } = parsed.data
    const [{ clinic, services, published }, clinics] = await Promise.all([
      readBooking(clinicId),
      listConvexTable('clinics', 10_000) as Promise<Row[]>,
    ])

    const available = new Set(services.map((service) => service.id))
    const serviceIds = wanted?.filter((id) => available.has(id))
    if (changes.enabled && serviceIds?.length === 0) {
      return NextResponse.json({ error: 'Choose at least one service', code: 'NO_SERVICES' }, { status: 400 })
    }

    // The public page opens the first clinic with that address, so it can only have one owner.
    const taken = new Set(
      clinics.filter((row) => String(row.id ?? row.legacyId) !== clinicId).map((row) => String(row.slug ?? ''))
    )
    let slug = parsed.data.slug === undefined ? normalizeSlug(clinic.slug as string | null) : normalizeSlug(parsed.data.slug)
    if (slug && taken.has(slug)) {
      return NextResponse.json({ error: 'Another clinic uses this address', code: 'SLUG_TAKEN' }, { status: 409 })
    }
    if (!slug && changes.enabled) slug = freeSlug(String(clinic.name ?? ''), taken)

    const now = new Date().toISOString()
    if (serviceIds) {
      await applyAllOrNothing(
        planPublishedServices(published, serviceIds, { clinicId, now }),
        rowFinder({ [PUBLISHED]: published })
      )
    }
    // Last, so the page never opens with the services of before.
    await patchConvexDocumentByLegacyId('clinics', clinicId, {
      slug,
      booking_config: mergeConfig(decodeConvexValue(clinic.booking_config), changes),
      updated_at: now,
    })
    return NextResponse.json({ success: true, slug })
  } catch (error) {
    console.error('[settings/booking][PUT] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
