/**
 * Rules of the online booking settings. Pure functions.
 */
import type { RowOperation, StoredRow } from '@/lib/snapshots'

export interface TimeRange {
  start: string
  end: string
}

export interface BookingConfig {
  enabled: boolean
  allow_new_patients: boolean
  require_phone: boolean
  require_notes: boolean
  max_advance_days: number
  min_advance_hours: number
  slot_duration_minutes: number
  working_hours: Record<string, TimeRange | null>
  buffer_minutes: number
  welcome_message: string | null
  confirmation_message: string | null
}

const WEEKDAY: TimeRange = { start: '09:00', end: '18:00' }

const DEFAULT_CONFIG: BookingConfig = {
  enabled: false,
  allow_new_patients: true,
  require_phone: true,
  require_notes: false,
  max_advance_days: 30,
  min_advance_hours: 2,
  slot_duration_minutes: 30,
  working_hours: {
    monday: WEEKDAY,
    tuesday: WEEKDAY,
    wednesday: WEEKDAY,
    thursday: WEEKDAY,
    friday: WEEKDAY,
    saturday: null,
    sunday: null,
  },
  buffer_minutes: 0,
  welcome_message: null,
  confirmation_message: null,
}

/** The configuration with the changes on top. What nobody mentions stays as it was. */
export function mergeConfig(stored: unknown, changes: Partial<BookingConfig> = {}): BookingConfig {
  const previous = (stored ?? {}) as Partial<BookingConfig>
  return {
    ...DEFAULT_CONFIG,
    ...previous,
    ...changes,
    working_hours: { ...DEFAULT_CONFIG.working_hours, ...previous.working_hours, ...changes.working_hours },
  }
}

/** Letters, numbers and hyphens: what fits in the address of the page. Null when nothing is left. */
export function normalizeSlug(value?: string | null): string | null {
  const slug = (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-|-$/g, '')
  return slug || null
}

/** An address for the clinic from its name, different from the ones in use. */
export function freeSlug(clinicName: string, taken: Set<string>): string {
  const base = normalizeSlug(clinicName) ?? 'clinica'
  if (!taken.has(base)) return base
  let number = 2
  while (taken.has(`${base}-${number}`)) number += 1
  return `${base}-${number}`
}

/** Leaves exactly these services published, in this order. The ones that stay keep their own settings. */
export function planPublishedServices(
  rows: StoredRow[],
  serviceIds: string[],
  { clinicId, now }: { clinicId: string; now: string }
): RowOperation[] {
  const table = 'public_booking_services'
  const kept = new Set<string>()
  const operations: RowOperation[] = Array.from(new Set(serviceIds)).flatMap((serviceId, index) => {
    const row = rows.find((candidate) => String(candidate.service_id) === serviceId)
    if (row) kept.add(row.id)
    if (row?.is_active === true && row.display_order === index) return []
    const stored = row ?? { id: crypto.randomUUID(), clinic_id: clinicId, service_id: serviceId, created_at: now }
    return [{ op: 'put' as const, table, row: { ...stored, display_order: index, is_active: true } }]
  })
  return [...operations, ...rows.filter((row) => !kept.has(row.id)).map(({ id }) => ({ op: 'delete' as const, table, id }))]
}
