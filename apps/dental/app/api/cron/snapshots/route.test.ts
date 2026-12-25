// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const steps: string[] = []
const createBackup = vi.fn(async (clinicId: string) => {
  steps.push(`save ${clinicId}`)
  if (clinicId === 'broken') throw new Error('no space')
  return { snapshotId: `backup-of-${clinicId}`, stats: { totalRecords: 3 } }
})
const deleteExpiredBackups = vi.fn(async (clinicId: string) => {
  steps.push(`clean ${clinicId}`)
  if (clinicId === 'stuck') throw new Error('no answer')
  return 5
})
const deleteLooseBackupFiles = vi.fn(async () => {
  steps.push('clean loose files')
  return 35
})
let clinics: Array<Record<string, unknown>> = []

vi.mock('@/lib/cron-auth', () => ({ requireCronAuth: () => null }))
vi.mock('@/lib/convex/server', () => ({
  listConvexTable: async () => clinics,
  getConvexDocumentByLegacyId: async () => ({ owner_id: 'owner', email: 'owner@laralis.test' }),
}))
vi.mock('@/lib/snapshots', () => ({
  createBackup: (clinicId: string) => createBackup(clinicId),
  deleteExpiredBackups: (clinicId: string) => deleteExpiredBackups(clinicId),
  deleteLooseBackupFiles: () => deleteLooseBackupFiles(),
  toStoredRow: (row: unknown) => row,
}))

import { GET } from './route'

const run = async () => (await GET(new NextRequest('http://localhost/api/cron/snapshots'))).json()

beforeEach(() => {
  vi.clearAllMocks()
  steps.length = 0
  clinics = [{ id: 'a', workspace_id: 'w' }, { id: 'b', workspace_id: 'w' }]
})

it('saves the backup of every clinic before deleting any old one', async () => {
  expect(await run()).toMatchObject({ success: true, created: 2, failed: 0, cleanedUp: 10, looseFiles: 35 })
  expect(steps).toEqual(['save a', 'save b', 'clean a', 'clean b', 'clean loose files'])
})

it('keeps the old backups of a clinic whose backup of today failed', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  clinics = [{ id: 'broken', workspace_id: 'w' }, { id: 'b', workspace_id: 'w' }]
  expect(await run()).toMatchObject({ success: false, created: 1, failed: 1, cleanedUp: 5 })
  expect(steps).toEqual(['save broken', 'save b', 'clean b'])
})

it('goes on with the others and says so when the old ones of a clinic cannot be deleted', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  clinics = [{ id: 'stuck', workspace_id: 'w' }, { id: 'b', workspace_id: 'w' }]
  expect(await run()).toMatchObject({ success: false, created: 2, failed: 0, cleanedUp: 5, cleanupFailed: 1, looseFiles: 0 })
  expect(deleteLooseBackupFiles).not.toHaveBeenCalled()
})

it('says so when the loose files cannot be deleted', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  deleteLooseBackupFiles.mockRejectedValueOnce(new Error('no answer'))
  expect(await run()).toMatchObject({ success: false, created: 2, cleanedUp: 10, cleanupFailed: 1, looseFiles: 0 })
})
