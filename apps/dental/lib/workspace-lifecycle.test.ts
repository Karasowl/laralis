import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)

import { fakeConvex } from '@/tests/helpers/fake-convex'
import { deleteClinicTree, deleteWorkspaceTree } from './workspace-lifecycle'

function seedClinic(id: string, workspaceId: string) {
  const own = (table: string, extra: Record<string, unknown> = {}) =>
    fakeConvex.seed(table, [{ id: `${table}-${id}`, clinic_id: id, ...extra }])

  fakeConvex.seed('clinics', [{ id, workspace_id: workspaceId, name: id }])
  own('patients', { first_name: 'Ana' })
  own('services')
  own('treatments', { patient_id: `patients-${id}`, service_id: `services-${id}` })
  own('scheduled_reminders', { status: 'pending' })
  own('public_bookings')
  own('leads')
  own('inbox_conversations')
  own('prescriptions')
  own('clinic_users', { user_id: 'owner', custom_permissions: { 'patients.view': true } })
  own('clinic_snapshots', { storage_path: `${id}/snapshots/one.json.gz` })
  // These hang from another row and have no clinic_id.
  fakeConvex.seed('service_supplies', [{ id: `recipe-${id}`, service_id: `services-${id}` }])
  fakeConvex.seed('inbox_messages', [{ id: `message-${id}`, conversation_id: `inbox_conversations-${id}` }])
  fakeConvex.seed('prescription_items', [{ id: `item-${id}`, prescription_id: `prescriptions-${id}` }])
  fakeConvex.files.set(`clinic-snapshots/${id}/snapshots/one.json.gz`, new Uint8Array([1]))
  fakeConvex.files.set(`clinic-snapshots/${id}/manifest.json`, new Uint8Array([1]))
}

describe('deleting clinics and workspaces on Convex', () => {
  beforeEach(() => {
    vi.stubEnv('DATA_READ_BACKEND', 'convex')
    vi.stubEnv('DATA_WRITE_MODE', 'convex')
    vi.stubEnv('CONVEX_AUTH_BRIDGE_SECRET', 'secret')
    fakeConvex.reset()
    fakeConvex.seed('workspaces', [{ id: 'ws-1', owner_id: 'owner' }, { id: 'ws-2', owner_id: 'owner' }])
    fakeConvex.seed('workspace_users', [
      { id: 'member-1', workspace_id: 'ws-1', user_id: 'owner' },
      { id: 'member-2', workspace_id: 'ws-2', user_id: 'owner' },
    ])
    fakeConvex.seed('categories', [{ id: 'system-category', clinic_id: null, is_system: true }])
    seedClinic('clinic-a', 'ws-1')
    seedClinic('clinic-b', 'ws-1')
    seedClinic('clinic-other', 'ws-2')
  })

  const idsMentioning = (id: string) => JSON.stringify(fakeConvex.dump()).includes(id)

  it('leaves nothing of the deleted clinic and nothing of the others changes', async () => {
    const before = fakeConvex.dump()
    await deleteClinicTree('clinic-a')

    expect(idsMentioning('clinic-a')).toBe(false)
    expect(Array.from(fakeConvex.files.keys()).some((path) => path.includes('clinic-a'))).toBe(false)
    expect(fakeConvex.files.size).toBe(4)
    const others = (dump: typeof before) =>
      Object.fromEntries(Object.entries(dump).map(([table, rows]) => [table, rows.filter((row) => !JSON.stringify(row).includes('clinic-a'))]))
    expect(fakeConvex.dump()).toEqual(others(before))
  })

  it('deletes the workspace with all its clinics, members and backups', async () => {
    await deleteWorkspaceTree('ws-1')

    for (const id of ['ws-1', 'clinic-a', 'clinic-b']) expect(idsMentioning(id)).toBe(false)
    expect(fakeConvex.rows('clinics').map((row) => row.id)).toEqual(['clinic-other'])
    expect(fakeConvex.rows('categories')).toHaveLength(1)
  })

  it('deletes nothing when the write fails', async () => {
    const before = fakeConvex.dump()
    fakeConvex.failOnBatch(1)

    await expect(deleteClinicTree('clinic-a')).rejects.toThrow('connection lost')
    expect(fakeConvex.dump()).toEqual(before)
    expect(fakeConvex.files.size).toBe(6)
  })
})
