import { createHash } from 'crypto'
import { gzip, ungzip } from 'pako'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)

import { fakeConvex, fakeConvexServer } from '@/tests/helpers/fake-convex'
import { createBackup, deleteExpiredBackups, deleteLooseBackupFiles, openBackup, restoreBackup } from './convex-backup'

const actor = { userId: 'owner', userEmail: 'owner@laralis.test' }
const manual = { type: 'manual' as const, ...actor }
const replace = { mode: 'replace' as const, createBackupFirst: true }

const fileOf = (id: string) => fakeConvex.files.get(`clinic-snapshots/a/snapshots/${id}.json.gz`)!

/** Everything except the backups themselves. */
function state() {
  const everything = fakeConvex.dump()
  delete everything.clinic_snapshots
  return everything
}

function seed() {
  fakeConvex.seed('clinics', [
    {
      id: 'a',
      workspace_id: 'ws',
      name: 'Centro',
      booking_config: { enabled: true },
      notification_settings: { sms: { twilio_auth_token: 'secret-token' } },
    },
    { id: 'b', workspace_id: 'ws', name: 'Norte' },
  ])
  fakeConvex.seed('patients', [
    { id: 'p1', clinic_id: 'a', first_name: 'Ana', phone: '555' },
    { id: 'p2', clinic_id: 'a', first_name: 'Beto' },
    { id: 'pb', clinic_id: 'b', first_name: 'Otra' },
  ])
  fakeConvex.seed('services', [{ id: 's1', clinic_id: 'a', price_cents: 50000 }])
  fakeConvex.seed('service_supplies', [{ id: 'r1', service_id: 's1', supply_id: 'x', qty: 2 }])
  fakeConvex.seed('treatments', [{ id: 't1', clinic_id: 'a', patient_id: 'p1', snapshot_costs: { 'a.b': 1 } }])
  fakeConvex.seed('categories', [{ id: 'shared', clinic_id: null, name: 'Shared' }])
  fakeConvex.seed('clinic_users', [{ id: 'm1', clinic_id: 'a', user_id: 'assistant', is_active: true }])
}

describe('backups on Convex', () => {
  beforeEach(() => {
    vi.stubEnv('CONVEX_AUTH_BRIDGE_SECRET', 'secret')
    fakeConvex.reset()
    seed()
  })

  it('goes back exactly to the day of the backup, and the restore can be undone', async () => {
    const original = state()
    const { snapshotId } = await createBackup('a', manual)

    await fakeConvexServer.patchConvexDocumentByLegacyId('patients', 'p1', { first_name: 'Changed', email: 'new@laralis.test' })
    await fakeConvexServer.deleteConvexDocumentByLegacyId('patients', 'p2')
    await fakeConvexServer.deleteConvexDocumentByLegacyId('service_supplies', 'r1')
    fakeConvex.seed('patients', [{ id: 'p3', clinic_id: 'a', first_name: 'Later' }])
    fakeConvex.seed('prescriptions', [{ id: 'rx', clinic_id: 'a', patient_id: 'p3' }])
    fakeConvex.seed('prescription_items', [{ id: 'rx-item', prescription_id: 'rx' }])
    await fakeConvexServer.patchConvexDocumentByLegacyId('clinics', 'a', { booking_config: { enabled: false } })
    const changed = state()

    const restored = await restoreBackup('a', fileOf(snapshotId), replace, actor)
    expect(restored.success).toBe(true)
    expect(state()).toEqual(original)

    await restoreBackup('a', fileOf(restored.preRestoreSnapshotId!), replace, actor)
    expect(state()).toEqual(changed)
  })

  it('does not give back access to someone removed after the backup', async () => {
    const { snapshotId } = await createBackup('a', manual)
    await fakeConvexServer.patchConvexDocumentByLegacyId('clinic_users', 'm1', { is_active: false })

    await restoreBackup('a', fileOf(snapshotId), replace, actor)
    expect(fakeConvex.rows('clinic_users')[0].is_active).toBe(false)
  })

  it('keeps credentials out of the file and in the clinic', async () => {
    const { snapshotId } = await createBackup('a', manual)
    expect(ungzip(fileOf(snapshotId), { to: 'string' })).not.toContain('secret-token')

    await fakeConvexServer.patchConvexDocumentByLegacyId('clinics', 'a', { name: 'Other' })
    await restoreBackup('a', fileOf(snapshotId), replace, actor)
    expect(fakeConvex.rows('clinics')[0]).toMatchObject({
      name: 'Centro',
      notification_settings: { sms: { twilio_auth_token: 'secret-token' } },
    })
  })

  it('changes nothing when the restore fails', async () => {
    const { snapshotId } = await createBackup('a', manual)
    await fakeConvexServer.deleteConvexDocumentByLegacyId('patients', 'p1')
    const before = state()
    fakeConvex.failOnBatch(1)

    await expect(restoreBackup('a', fileOf(snapshotId), replace, actor)).rejects.toThrow('connection lost')
    expect(state()).toEqual(before)
  })

  it('changes nothing when the safety copy cannot be saved', async () => {
    const { snapshotId } = await createBackup('a', manual)
    await fakeConvexServer.deleteConvexDocumentByLegacyId('patients', 'p1')
    const before = state()
    const upload = vi.spyOn(fakeConvexServer, 'uploadConvexStorageObject').mockRejectedValueOnce(new Error('no space'))

    await expect(restoreBackup('a', fileOf(snapshotId), replace, actor)).rejects.toThrow('no space')
    expect(state()).toEqual(before)
    upload.mockRestore()
  })

  it('does not list a backup whose file could not be stored', async () => {
    const upload = vi.spyOn(fakeConvexServer, 'uploadConvexStorageObject').mockRejectedValueOnce(new Error('no space'))
    await expect(createBackup('a', manual)).rejects.toThrow('no space')
    expect(fakeConvex.rows('clinic_snapshots')).toEqual([])
    upload.mockRestore()
  })

  it('detects one changed value and a file of another clinic', async () => {
    const { snapshotId } = await createBackup('a', manual)
    const file = fileOf(snapshotId)
    const tampered = gzip(ungzip(file, { to: 'string' }).replace('50000', '10000'))

    expect(() => openBackup(tampered, 'a')).toThrow(/checksum/i)
    expect(() => openBackup(file.slice(0, 40), 'a')).toThrow(/damaged/i)
    expect(() => openBackup(file, 'b')).toThrow(/another clinic/i)
  })

  it('restores a backup made before this format without touching the recipes it never had', async () => {
    const data = { patients: [{ id: 'p1', clinic_id: 'a', first_name: 'Ana', phone: '555' }], service_supplies: [], services: [] }
    const bundle = createHash('sha256').update(JSON.stringify(data, Object.keys(data).sort())).digest('hex')
    const old = gzip(JSON.stringify({ metadata: { clinicId: 'a', checksums: { bundle } }, manifest: {}, data }))

    const result = await restoreBackup('a', old, replace, actor)
    expect(result.warnings).toEqual(['RECIPES_NOT_IN_BACKUP', 'OLD_BACKUP_INCOMPLETE'])
    expect(fakeConvex.rows('patients').map((row) => row.id)).toEqual(['p1', 'pb'])
    expect(fakeConvex.rows('service_supplies')).toHaveLength(1)
    // A table that the old backup does not mention stays as it is.
    expect(fakeConvex.rows('treatments')).toHaveLength(1)
  })

  it('says when an old backup could not bring everything', async () => {
    const data = { patients: [], treatments: [{ id: 't1', clinic_id: 'a', patient_id: 'p1' }] }
    const bundle = createHash('sha256').update(JSON.stringify(data, Object.keys(data).sort())).digest('hex')
    const old = gzip(JSON.stringify({ metadata: { clinicId: 'a', checksums: { bundle } }, manifest: {}, data }))
    const result = await restoreBackup('a', old, replace, actor)
    expect(result.warnings).toContain('OLD_BACKUP_INCOMPLETE')
    expect(fakeConvex.rows('patients').map((row) => row.id)).toEqual(['p1', 'p2', 'pb'])
  })

  it('brings what the patients had in favor with their treatments, also when only these are asked for', async () => {
    fakeConvex.seed('patient_credits', [{ id: 'c1', clinic_id: 'a', patient_id: 'p1', treatment_id: 't1', amount_cents: 50000 }])
    const { snapshotId } = await createBackup('a', manual)
    const original = state()
    fakeConvex.seed('patient_credits', [{ id: 'c2', clinic_id: 'a', patient_id: 'p1', treatment_id: 't1', amount_cents: -50000 }])

    await restoreBackup('a', fileOf(snapshotId), { ...replace, tables: ['treatments'] }, actor)
    expect(state()).toEqual(original)
  })

  it('does not take the booking address of another clinic', async () => {
    fakeConvex.seed('clinics', [{ id: 'a', workspace_id: 'ws', name: 'Centro', slug: 'sonrisa' }])
    const { snapshotId } = await createBackup('a', manual)
    fakeConvex.seed('clinics', [
      { id: 'a', workspace_id: 'ws', name: 'Otro nombre', slug: 'centro' },
      { id: 'b', workspace_id: 'ws', name: 'Norte', slug: 'sonrisa' },
    ])
    const { warnings } = await restoreBackup('a', fileOf(snapshotId), replace, actor)
    expect(fakeConvex.rows('clinics')).toMatchObject([{ id: 'a', name: 'Centro', slug: 'centro' }, { id: 'b', slug: 'sonrisa' }])
    expect(warnings).toEqual(['ADDRESS_IN_USE'])
  })

  it('only counts in a trial run', async () => {
    const { snapshotId } = await createBackup('a', manual)
    await fakeConvexServer.deleteConvexDocumentByLegacyId('patients', 'p1')
    const before = fakeConvex.dump()

    const result = await restoreBackup('a', fileOf(snapshotId), { ...replace, dryRun: true }, actor)
    expect(result.restoredRecords.patients).toBe(2)
    expect(fakeConvex.dump()).toEqual(before)
  })

  it('deletes the backups older than 30 days with their files', async () => {
    const { snapshotId } = await createBackup('a', { ...manual, type: 'scheduled' })
    const inDays = (days: number) => Date.now() + days * 24 * 60 * 60 * 1000

    expect(await deleteExpiredBackups('a', inDays(29))).toBe(0)
    expect(await deleteExpiredBackups('a', inDays(31))).toBe(1)
    expect(fakeConvex.rows('clinic_snapshots')).toEqual([])
    expect(fileOf(snapshotId)).toBeUndefined()
  })

  it('finishes the next night what stopped halfway, and leaves no file behind', async () => {
    const { snapshotId } = await createBackup('a', { ...manual, type: 'scheduled' })
    const later = Date.now() + 31 * 24 * 60 * 60 * 1000
    const remove = vi.spyOn(fakeConvexServer, 'deleteConvexDocumentByLegacyId').mockRejectedValueOnce(new Error('no answer'))

    await expect(deleteExpiredBackups('a', later)).rejects.toThrow('no answer')
    expect(fakeConvex.rows('clinic_snapshots')).toHaveLength(1)
    expect(fileOf(snapshotId)).toBeUndefined()

    expect(await deleteExpiredBackups('a', later)).toBe(1)
    expect(fakeConvex.rows('clinic_snapshots')).toEqual([])
    remove.mockRestore()
  })

  it('deletes hundreds of old backups, and keeps the recent ones, the ones made by hand and those of another clinic', async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
    const row = (clinic_id: string, id: string, days: number, type = 'scheduled') => ({ id, clinic_id, type, created_at: daysAgo(days) })
    const old = Array.from({ length: 204 }, (_, index) => row('a', `old-${index}`, 31 + index))
    const kept = [row('a', 'today', 0), row('a', 'day-29', 29), row('a', 'by-hand', 200, 'manual'), row('b', 'of-another', 200)]
    const undated = { id: 'undated', clinic_id: 'a', type: 'scheduled', created_at: null }
    fakeConvex.seed('clinic_snapshots', [...old, ...kept, undated])
    for (const { id, clinic_id } of [...old, ...kept]) fakeConvex.files.set(`clinic-snapshots/${clinic_id}/snapshots/${id}.json.gz`, new Uint8Array([1]))

    expect(await deleteExpiredBackups('a')).toBe(204)
    expect(fakeConvex.rows('clinic_snapshots').map((snapshot) => snapshot.id).sort()).toEqual(['by-hand', 'day-29', 'of-another', 'today', 'undated'])
    expect(Array.from(fakeConvex.files.keys()).filter((path) => path.includes('/old-'))).toEqual([])
    expect(fakeConvex.files.size).toBe(4)
  })

  it('deletes only the old backup files that lost their row', async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
    const object = (path: string, days: number | null, bucket = 'clinic-snapshots') => ({
      id: `${bucket}/${path}`, bucket, path, convex_created_at: days === null ? null : daysAgo(days),
    })
    fakeConvex.seed('clinic_snapshots', [
      { id: 'by-hand', clinic_id: 'a', type: 'manual', created_at: daysAgo(200) },
      { id: 'recent', clinic_id: 'a', type: 'scheduled', created_at: daysAgo(3) },
    ])
    const loose = [object('a/snapshots/loose-1.json.gz', 31), object('gone-clinic/snapshots/loose-2.json.gz', 200)]
    const kept = [
      object('a/snapshots/by-hand.json.gz', 200),
      object('a/snapshots/recent.json.gz', 3),
      object('a/snapshots/being-saved.json.gz', 0),
      object('a/snapshots/undated.json.gz', null),
      object('a/manifest.json', 200),
      object('a/snapshots/loose-3.json.gz', 200, 'another-bucket'),
    ]
    fakeConvex.seed('storage_objects', [...loose, ...kept])
    for (const { id } of [...loose, ...kept]) fakeConvex.files.set(id, new Uint8Array([1]))

    expect(await deleteLooseBackupFiles()).toBe(2)
    expect(Array.from(fakeConvex.files.keys()).sort()).toEqual(kept.map(({ id }) => id).sort())
  })

  it('deletes no file when it cannot tell whether it has a row', async () => {
    fakeConvex.seed('storage_objects', [{ id: 'x', bucket: 'clinic-snapshots', path: 'a/snapshots/x.json.gz', convex_created_at: '2026-05-01T00:00:00Z' }])
    fakeConvex.files.set('clinic-snapshots/a/snapshots/x.json.gz', new Uint8Array([1]))
    const find = vi.spyOn(fakeConvexServer, 'getConvexDocumentByLegacyId').mockRejectedValueOnce(new Error('no answer'))

    await expect(deleteLooseBackupFiles()).rejects.toThrow('no answer')
    expect(fakeConvex.files.size).toBe(1)
    find.mockRestore()
  })
})
