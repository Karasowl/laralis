import { beforeEach, describe, expect, it } from 'vitest'
import {
  deleteByLegacyId,
  deleteStorageObject,
  findByLegacyId,
  findStorageObject,
  patchByLegacyId,
  recordStorageObject,
  upsertByLegacyId,
} from './migration'
import { createFakeCtx, runHandler } from './lib/fakeDb.test-helper'

const secret = 'test-secret'
const patients = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `p${index}`, legacyId: `p${index}`, first_name: `Paciente ${index}` }))

beforeEach(() => {
  process.env.CONVEX_AUTH_BRIDGE_SECRET = secret
})

describe('saving one row', () => {
  it('creates it without reading the rest of the table', async () => {
    const ctx = createFakeCtx({ patients: patients(300) })
    const result = await runHandler(upsertByLegacyId, ctx, {
      secret, table: 'patients', legacyId: 'new', row: { first_name: 'Nueva' },
    })
    expect(result.updated).toBe(false)
    expect(ctx.stored.patients).toHaveLength(301)
    expect(ctx.reads.rows).toBe(0)
  })

  it('updates the same row instead of adding another one', async () => {
    const ctx = createFakeCtx({ patients: patients(3) })
    await runHandler(upsertByLegacyId, ctx, { secret, table: 'patients', legacyId: 'p1', row: { first_name: 'Otra' } })
    await runHandler(patchByLegacyId, ctx, { secret, table: 'patients', legacyId: 'p1', patch: { phone: '5550001' } })
    expect(ctx.stored.patients).toHaveLength(3)
    expect(ctx.stored.patients[1]).toMatchObject({ id: 'p1', first_name: 'Otra', phone: '5550001' })
    expect(ctx.stored.patients[0].phone).toBeUndefined()
  })

  it('finds, updates and deletes old rows that only carry the uuid in id', async () => {
    const ctx = createFakeCtx({ patients: [{ id: 'old', first_name: 'Antigua' }, ...patients(2)] })
    expect(await runHandler(findByLegacyId, ctx, { secret, table: 'patients', legacyId: 'old' })).toMatchObject({ first_name: 'Antigua' })
    await runHandler(upsertByLegacyId, ctx, { secret, table: 'patients', legacyId: 'old', row: { first_name: 'Corregida' } })
    expect(ctx.stored.patients).toHaveLength(3)
    expect(await runHandler(deleteByLegacyId, ctx, { secret, table: 'patients', legacyId: 'old' })).toMatchObject({ deleted: true })
    expect(ctx.stored.patients.map((row) => row.id)).toEqual(['p0', 'p1'])
  })

  it('reports a missing row without touching the others', async () => {
    const ctx = createFakeCtx({ patients: patients(2) })
    const args = { secret, table: 'patients', legacyId: 'missing' }
    expect(await runHandler(patchByLegacyId, ctx, { ...args, patch: { phone: '1' } })).toMatchObject({ missing: true })
    expect(await runHandler(deleteByLegacyId, ctx, args)).toMatchObject({ missing: true, deleted: false })
    expect(ctx.stored.patients).toHaveLength(2)
  })
})

describe('stored files', () => {
  const file = (bucket: string, path: string) => ({ secret, bucket, path, storageId: `blob-${bucket}-${path}`, size: 10 })

  it('keeps one record per bucket and path, and deletes only that one', async () => {
    const deletedBlobs: string[] = []
    const ctx = Object.assign(createFakeCtx({}), { storage: { delete: async (id: string) => deletedBlobs.push(id) } })
    await runHandler(recordStorageObject, ctx, file('snapshots', 'a/1.json'))
    await runHandler(recordStorageObject, ctx, file('snapshots', 'a/2.json'))
    await runHandler(recordStorageObject, ctx, file('exports', 'a/1.json'))
    expect(await runHandler(recordStorageObject, ctx, file('snapshots', 'a/1.json'))).toMatchObject({ updated: true })
    expect(ctx.stored.storage_objects).toHaveLength(3)

    await runHandler(deleteStorageObject, ctx, { secret, bucket: 'snapshots', path: 'a/1.json' })
    expect(deletedBlobs).toEqual(['blob-snapshots-a/1.json'])
    expect(await runHandler(findStorageObject, ctx, { secret, bucket: 'snapshots', path: 'a/1.json' })).toBeNull()
    expect(await runHandler(findStorageObject, ctx, { secret, bucket: 'exports', path: 'a/1.json' })).toMatchObject({ bucket: 'exports' })
  })
})
