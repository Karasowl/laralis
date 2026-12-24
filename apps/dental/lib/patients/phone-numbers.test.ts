import { describe, expect, it } from 'vitest'
import { isFullPhone, readPhones } from './phone-numbers'

const numbers = (text: string | null) => readPhones(text).map(({ digits, hasPlus }) => (hasPlus ? '+' : '') + digits)

describe('reading a phone field', () => {
  it('reads one number, however it is typed', () => {
    expect(numbers('(722) 555-0101')).toEqual(['7225550101'])
    expect(numbers('+52 1 722 555 0101')).toEqual(['+5217225550101'])
    expect(numbers('Tel. 722.555.0101 (mamá)')).toEqual(['7225550101'])
    expect(numbers('044 722 555 0101')).toEqual(['7225550101'])
  })

  it('reads a number copied from another app, with signs that are not seen', () => {
    expect(numbers('\u202a+52 722 555 0101\u202c')).toEqual(['+527225550101'])
    expect(numbers('722\u2011555\u20110101')).toEqual(['7225550101'])
  })

  it('separates two numbers written in the same field', () => {
    const both = ['7225550101', '5512340000']
    expect(numbers('7225550101 / 5512340000')).toEqual(both)
    expect(numbers('722 555 0101, 55 1234 0000')).toEqual(both)
    expect(numbers('722 555 0101 y 55 1234 0000')).toEqual(both)
    expect(numbers('722 555 0101 - 55 1234 0000')).toEqual(both)
    expect(numbers('casa 7225550101 cel 5512340000')).toEqual(both)
    expect(numbers('+52 722 555 0101 +52 55 1234 0000')).toEqual(['+527225550101', '+525512340000'])
  })

  it('leaves out an extension and what is not a number', () => {
    expect(numbers('722 555 0101 ext 12')).toEqual(['7225550101'])
    expect(numbers('722 555 0101 #305')).toEqual(['7225550101'])
    expect(numbers('72255501015512340000333')).toEqual([])
    expect(numbers('no tiene')).toEqual([])
    expect(numbers(null)).toEqual([])
  })
})

describe('a phone where somebody can be called', () => {
  it.each(['722 555 0101', '52 722 555 0101', '+52 1 722 555 0101', '044 722 555 0101', '01 722 555 0101', '+1 305 555 0101', '+506 8888 0000', '722 555 0101 ext 12'])(
    'is %s', (phone) => { expect(isFullPhone(phone)).toBe(true) }
  )

  it.each(['722 555 010', '555 0101', '722 555 01011', '7225550101 0101', '+52 722 555 010', '+52 722 555 01', '+1 305', 'no tengo', ''])(
    'is not "%s"', (phone) => { expect(isFullPhone(phone)).toBe(false) }
  )
})
