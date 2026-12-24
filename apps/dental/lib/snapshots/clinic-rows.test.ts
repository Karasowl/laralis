import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>> }))

vi.mock('@/lib/convex/server', async () => {
  const { decodeConvexValue } = await import('@/lib/convex/legacy')
  return {
    decodeConvexValue,
    listConvexDocumentsByClinic: async (table: string, clinicId: string) =>
      (store.tables[table] ?? []).filter((row) => row.clinic_id === clinicId),
    listConvexTable: async (table: string) => store.tables[table] ?? [],
  }
})

import { CLINIC_TABLES, readClinicRows, rowFinder } from './clinic-rows'

describe('clinic rows', () => {
  beforeEach(() => {
    store.tables = {
      services: [
        { id: 'service-a', clinic_id: 'a' },
        { id: 'service-b', clinic_id: 'b' },
      ],
      // The app saves the recipe of a service without clinic_id.
      service_supplies: [
        { id: 'recipe-a', service_id: 'service-a', supply_id: 'x' },
        { id: 'recipe-b', service_id: 'service-b', supply_id: 'x' },
        { id: 'recipe-seeded', service_id: 'service-a', clinic_id: 'a' },
      ],
      chat_sessions: [{ id: 'chat-a', clinic_id: 'a' }],
      chat_messages: [{ id: 'message-a', session_id: 'chat-a' }],
      ai_feedback: [{ id: 'feedback-a', message_id: 'message-a' }],
      patients: [{ id: 'patient-a', legacyId: 'patient-a', _id: 'internal', clinic_id: 'a', convex_updated_at: 'x' }],
    }
  })

  it('includes the rows that belong to the clinic through another row, and only those', async () => {
    const rows = await readClinicRows('a')

    expect(rows.service_supplies.map((row) => row.id).sort()).toEqual(['recipe-a', 'recipe-seeded'])
    expect(rows.ai_feedback.map((row) => row.id)).toEqual(['feedback-a'])
    expect(rows.services.map((row) => row.id)).toEqual(['service-a'])
  })

  it('reads only the tables asked for, even when it needs their parents', async () => {
    expect(Object.keys(await readClinicRows('a', ['ai_feedback']))).toEqual(['ai_feedback'])
  })

  it('returns rows without Convex bookkeeping', async () => {
    const { patients } = await readClinicRows('a', ['patients'])
    expect(patients).toEqual([{ id: 'patient-a', clinic_id: 'a' }])
  })

  it('refuses to work with a table it cannot read completely', async () => {
    store.tables.patients = Array.from({ length: 10_000 }, (_, index) => ({ id: `p${index}`, clinic_id: 'a' }))
    await expect(readClinicRows('a', ['patients'])).rejects.toThrow(/patients/)
    store.tables.patients.length = 8_192
    await expect(readClinicRows('a', ['patients'])).rejects.toThrow(/patients/)
    // A read by pages brings them all
    store.tables.patients = Array.from({ length: 10_500 }, (_, index) => ({ id: `p${index}`, clinic_id: 'a' }))
    expect((await readClinicRows('a', ['patients'])).patients).toHaveLength(10_500)
  })

  it('never lists rows of the workspace, of a person or of the system', () => {
    for (const table of ['workspaces', 'clinics', 'workspace_users', 'user_settings', 'supabase_auth_users']) {
      expect(CLINIC_TABLES).not.toContain(table)
    }
    expect(CLINIC_TABLES).toContain('scheduled_reminders')
    expect(CLINIC_TABLES).toContain('public_bookings')
  })

  it('finds a row as it was read', async () => {
    const find = rowFinder(await readClinicRows('a'))
    expect(find('services', 'service-a')).toMatchObject({ clinic_id: 'a' })
    expect(find('services', 'service-b')).toBeUndefined()
  })
})
