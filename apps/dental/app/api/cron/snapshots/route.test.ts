// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const createBackup = vi.fn(async (clinicId: string) => {
  if (clinicId === 'broken') throw new Error('no space')
  return { snapshotId: `backup-of-${clinicId}`, stats: { totalRecords: 3 } }
})
const deleteExpiredBackups = vi.fn(async () => 814)
let clinics: Array<Record<string, unknown>> = []

vi.mock('@/lib/cron-auth', () => ({ requireCronAuth: () => null }))
vi.mock('@/lib/convex/server', () => ({
  listConvexTable: async () => clinics,
  getConvexDocumentByLegacyId: async () => ({ owner_id: 'owner', email: 'owner@laralis.test' }),
}))
vi.mock('@/lib/snapshots', () => ({
  createBackup: (clinicId: string) => createBackup(clinicId),
  deleteExpiredBackups: () => deleteExpiredBackups(),
  toStoredRow: (row: unknown) => row,
}))

import { GET } from './route'

const run = async () => (await GET(new NextRequest('http://localhost/api/cron/snapshots'))).json()

beforeEach(() => {
  vi.clearAllMocks()
  clinics = [{ id: 'a', workspace_id: 'w' }, { id: 'b', workspace_id: 'w' }]
})

it('saves a backup of every clinic and deletes none of the old ones', async () => {
  expect(await run()).toMatchObject({ success: true, created: 2, failed: 0 })
  expect(createBackup.mock.calls).toEqual([['a'], ['b']])
  expect(deleteExpiredBackups).not.toHaveBeenCalled()
})

it('goes on with the others when the backup of a clinic fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  clinics = [{ id: 'broken', workspace_id: 'w' }, { id: 'b', workspace_id: 'w' }]
  expect(await run()).toMatchObject({ success: false, created: 1, failed: 1 })
})
