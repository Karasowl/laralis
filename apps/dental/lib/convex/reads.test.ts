import { beforeEach, describe, expect, it, vi } from 'vitest'

const query = vi.hoisted(() => vi.fn())
vi.mock('./client', () => ({
  getConvexHttpClient: () => ({ query }),
  getConvexBridgeSecret: () => 'secret',
}))

import { getFunctionName } from 'convex/server'
import { forgetMissingFunctions } from './deployed'
import { readConvexRows } from './reads'

const SIZE = 10_050
const all = Array.from({ length: SIZE }, (_, index) => ({ id: index }))
const names = () => query.mock.calls.map(([fn]) => getFunctionName(fn))

/** A deployment with lib/reads:page. */
function deployed() {
  query.mockImplementation(async (_fn, args) => {
    const start = Number(args.cursor ?? 0)
    const end = Math.min(start + (args.numItems ?? 4000), SIZE)
    return { rows: all.slice(start, end), cursor: end < SIZE ? String(end) : null }
  })
}

beforeEach(() => {
  query.mockReset()
  forgetMissingFunctions()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('readConvexRows', () => {
  it('returns every row whatever number the caller uses to say all', async () => {
    deployed()
    for (const limit of [500, 1000, 2000, 10000]) {
      expect(await readConvexRows('treatments', { clinicId: 'a' }, limit)).toHaveLength(SIZE)
    }
  })

  it('respects a small limit and reads no more than that', async () => {
    deployed()
    expect(await readConvexRows('settings_time', { clinicId: 'a' }, 10)).toHaveLength(10)
    expect(query).toHaveBeenCalledTimes(1)
    expect(query.mock.calls[0][1]).toMatchObject({ table: 'settings_time', clinicId: 'a', numItems: 10 })
  })

  it('works with a deployment that does not have the new function yet, asking for it only once', async () => {
    query.mockImplementation(async (fn, args) => {
      if (getFunctionName(fn) === 'lib/reads:page') throw new Error('[Request ID: 1] Server Error')
      return all.slice(0, Math.min(args.limit, 300))
    })
    expect(await readConvexRows('patients', { clinicId: 'a' }, 500)).toHaveLength(300)
    expect(await readConvexRows('clinics', { workspaceId: 'w' }, 10000)).toHaveLength(300)
    expect(await readConvexRows('categories', {}, 10000)).toHaveLength(300)
    expect(names()).toEqual([
      'lib/reads:page', 'migration:listByClinic', 'migration:listByWorkspace', 'migration:listTable',
    ])
  })

  it('passes on the error when Convex does not answer at all', async () => {
    query.mockRejectedValue(new TypeError('fetch failed'))
    await expect(readConvexRows('patients', { clinicId: 'a' }, 500)).rejects.toThrow('fetch failed')
    // A passing failure does not mark the function as missing.
    deployed()
    query.mockClear()
    await readConvexRows('patients', { clinicId: 'a' }, 10)
    expect(names()).toEqual(['lib/reads:page'])
  })
})
