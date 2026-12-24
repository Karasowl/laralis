import { describe, expect, it } from 'vitest'
import { numberFrom, readJson } from './validation'

const read = (body: string) => readJson(new Request('http://localhost', { method: 'POST', body }))

describe('readJson', () => {
  it.each(['null', '[]', '"text"', '7', 'true', '', '{'])('refuses %j, because it has no fields', async (body) => {
    const result = await read(body)
    expect('error' in result && result.error.status).toBe(400)
  })

  it('returns the fields it received', async () => {
    expect(await read('{"name":"Resina"}')).toEqual({ data: { name: 'Resina' } })
  })
})

describe('numberFrom', () => {
  it('reads numbers and texts that are a number', () => {
    expect([7, 0, -1.5, '7', ' 7.5 '].map(numberFrom)).toEqual([7, 0, -1.5, 7, 7.5])
  })

  it('takes nothing else for a number', () => {
    for (const value of [true, false, [], [7], {}, null, undefined, '', ' ', 'abc']) expect(numberFrom(value)).toBeNaN()
  })
})
