import { describe, expect, it } from 'vitest'
import { freeSlug, mergeConfig, normalizeSlug, planPublishedServices } from './booking-settings'

describe('online booking settings', () => {
  it('changes only what comes, also inside the hours', () => {
    const stored = { enabled: true, max_advance_days: 90, theme: 'blue', working_hours: { monday: null, tuesday: { start: '10:00', end: '14:00' } } }
    const saved = mergeConfig(stored, { min_advance_hours: 4, working_hours: { monday: { start: '08:00', end: '12:00' } } })
    expect(saved).toMatchObject({ enabled: true, max_advance_days: 90, theme: 'blue', min_advance_hours: 4 })
    expect(saved.working_hours).toMatchObject({ monday: { start: '08:00' }, tuesday: { start: '10:00' }, sunday: null })
    expect(mergeConfig(null).enabled).toBe(false)
  })

  it('makes an address from any name, and never one in use', () => {
    expect(normalizeSlug('  Clínica Dental Ñandú & Cía. ')).toBe('clinica-dental-nandu-cia')
    expect(normalizeSlug('¡¡!!')).toBeNull()
    expect(freeSlug('Sonrisa', new Set())).toBe('sonrisa')
    expect(freeSlug('Sonrisa', new Set(['sonrisa', 'sonrisa-2']))).toBe('sonrisa-3')
    expect(freeSlug('笑顔', new Set())).toBe('clinica')
  })

  it('keeps the duration of a published service and touches only what changed', () => {
    const rows = [
      { id: 'r1', service_id: 'a', display_order: 0, is_active: true, custom_duration_minutes: 45 },
      { id: 'r2', service_id: 'b', display_order: 1, is_active: true, custom_duration_minutes: 20 },
      { id: 'r3', service_id: 'a', display_order: 5, is_active: false },
    ]
    const context = { clinicId: 'clinic', now: 'today' }
    expect(planPublishedServices(rows.slice(0, 2), ['a', 'b'], context)).toEqual([])
    const operations = planPublishedServices(rows, ['b', 'c'], context)
    expect(operations).toMatchObject([
      { op: 'put', row: { id: 'r2', display_order: 0, custom_duration_minutes: 20 } },
      { op: 'put', row: { service_id: 'c', clinic_id: 'clinic', display_order: 1, is_active: true } },
      { op: 'delete', id: 'r1' },
      { op: 'delete', id: 'r3' },
    ])
    expect(planPublishedServices([], ['a', 'a'], context)).toHaveLength(1)
  })
})
