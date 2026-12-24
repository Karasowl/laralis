import { beforeEach, describe, expect, it, vi } from 'vitest'

const convex = vi.hoisted(() => ({ mutation: vi.fn(), upsert: vi.fn(), remove: vi.fn() }))

vi.mock('@/lib/convex/server', async () => {
  const { prepareConvexRow } = await import('@/lib/convex/legacy')
  return {
    prepareConvexRow,
    getConvexHttpClient: () => ({ mutation: convex.mutation }),
    upsertConvexDocumentByLegacyId: convex.upsert,
    deleteConvexDocumentByLegacyId: convex.remove,
  }
})

type Module = typeof import('./row-batch')
let batch: Module

const put = (id: string, extra: Record<string, unknown> = {}) =>
  ({ op: 'put', table: 'patients', row: { id, ...extra } }) as const

describe('row batch', () => {
  beforeEach(async () => {
    vi.resetModules()
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_CONVEX_URL = 'http://127.0.0.1:3210'
    process.env.CONVEX_AUTH_BRIDGE_SECRET = 'secret'
    batch = await import('./row-batch')
  })

  it('splits by number of operations and by size without losing or reordering any', () => {
    const operations = Array.from({ length: 5 }, (_, index) => put(`p${index}`, { notes: 'x'.repeat(50) }))

    expect(batch.splitIntoBatches(operations, 2).map((part) => part.length)).toEqual([2, 2, 1])
    expect(batch.splitIntoBatches(operations, 100, 160).map((part) => part.length)).toEqual([2, 2, 1])
    expect(batch.splitIntoBatches(operations, 2).flat()).toEqual(operations)
  })

  it('sends everything in one transaction, with the JSON keys encoded as Convex needs them', async () => {
    convex.mutation.mockResolvedValue({})
    await batch.applyRowOperations([
      put('p1', { custom_permissions: { 'patients.view': true } }),
      { op: 'delete', table: 'patients', id: 'p2' },
    ])

    expect(convex.mutation).toHaveBeenCalledTimes(2) // availability check + the batch
    const { operations } = convex.mutation.mock.calls[1][1]
    expect(operations).toHaveLength(2)
    expect(operations[0]).toMatchObject({ op: 'put', legacyId: 'p1' })
    expect(operations[0].row.custom_permissions).toEqual({ patients_u2e_view: true })
    expect(operations[1]).toEqual({ op: 'delete', table: 'patients', legacyId: 'p2' })
  })

  it('reports what was already stored when a later batch fails', async () => {
    const operations = Array.from({ length: batch.MAX_BATCH_OPERATIONS + 1 }, (_, index) => put(`p${index}`))
    convex.mutation
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('connection lost'))

    const error = await batch.applyRowOperations(operations).catch((caught) => caught)

    expect(error).toBeInstanceOf(batch.PartialWriteError)
    expect(error.message).toBe('connection lost')
    // The last one too: it may have been stored although its answer was lost.
    expect(error.applied).toHaveLength(batch.MAX_BATCH_OPERATIONS + 1)
  })

  it('waits and goes on when Convex asks for less per second', async () => {
    vi.useFakeTimers()
    const tooMuch = new Error('Uncaught Error: TooManyWrites, limited to 4 MiB bytes written per second')
    convex.mutation.mockResolvedValueOnce({}).mockRejectedValueOnce(tooMuch).mockRejectedValueOnce(tooMuch).mockResolvedValue({})
    const done = batch.applyRowOperations([put('p1')])
    await vi.runAllTimersAsync()
    await done
    expect(convex.mutation).toHaveBeenCalledTimes(4)
    vi.useRealTimers()
  })

  it('does not start many changes one by one, which could be cut halfway', async () => {
    convex.mutation.mockRejectedValue(new Error('Could not find public function'))
    const many = Array.from({ length: 201 }, (_, index) => put(`p${index}`))
    await expect(batch.applyAllOrNothing(many, () => null)).rejects.toThrow(/not deployed/)
    expect(convex.upsert).not.toHaveBeenCalled()
    expect(convex.remove).not.toHaveBeenCalled()
  })

  it('works one row at a time while the new Convex function is not published', async () => {
    convex.mutation.mockRejectedValue(new Error('Could not find public function'))
    await batch.applyRowOperations([put('p1', { name: 'Ana' }), { op: 'delete', table: 'patients', id: 'p2' }])

    expect(convex.upsert).toHaveBeenCalledWith('patients', 'p1', { id: 'p1', name: 'Ana' })
    expect(convex.remove.mock.calls).toEqual([['patients', 'p1'], ['patients', 'p2']])
  })

  it('undoes the batches already stored when a later one fails', async () => {
    const before = new Map([['p0', { id: 'p0', name: 'Before' }]])
    const operations = Array.from({ length: batch.MAX_BATCH_OPERATIONS + 1 }, (_, index) => put(`p${index}`))
    convex.mutation
      .mockResolvedValueOnce({}) // availability
      .mockResolvedValueOnce({}) // first batch
      .mockRejectedValueOnce(new Error('connection lost')) // second batch
      .mockResolvedValue({}) // undo

    await expect(
      batch.applyAllOrNothing(operations, (_table, id) => before.get(id))
    ).rejects.toThrow('connection lost')

    const undo = convex.mutation.mock.calls.slice(3).flatMap(([, { operations: part }]) => part)
    expect(undo).toHaveLength(batch.MAX_BATCH_OPERATIONS + 1)
    expect(undo.at(-1)).toMatchObject({ op: 'put', legacyId: 'p0', row: { name: 'Before' } })
    expect(undo[0]).toEqual({ op: 'delete', table: 'patients', legacyId: `p${batch.MAX_BATCH_OPERATIONS}` })
  })
})
