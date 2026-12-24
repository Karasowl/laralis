import { describe, expect, it } from 'vitest'
import { STORAGE_FALLBACK } from './storage-fallback'

const run = (page: object) => new Function('window', STORAGE_FALLBACK)(page) as void

describe('storage fallback', () => {
  it('gives a storage that lasts while the page is open when the browser forbids it', () => {
    const forbidden = { configurable: true, get: (): Storage => { throw new Error('Access is denied') } }
    const page = Object.defineProperties({}, { localStorage: forbidden, sessionStorage: forbidden }) as Window
    run(page)

    page.localStorage.setItem('language', 'es')
    page.localStorage.setItem('tries', 2 as unknown as string)
    expect(page.localStorage.getItem('language')).toBe('es')
    expect(page.localStorage.getItem('tries')).toBe('2')
    expect(page.localStorage.getItem('other')).toBeNull()
    expect([page.localStorage.length, page.localStorage.key(0), page.localStorage.key(5)]).toEqual([2, 'language', null])
    expect(Object.keys(page.localStorage)).toEqual([])
    expect(page.sessionStorage.getItem('language')).toBeNull()

    page.localStorage.removeItem('language')
    expect(page.localStorage.getItem('language')).toBeNull()
    page.localStorage.clear()
    expect(page.localStorage.length).toBe(0)
  })

  it('works where the phone app that opens the link has none', () => {
    const page = { localStorage: null, sessionStorage: null } as unknown as Window
    run(page)
    page.sessionStorage.setItem('a', '1')
    expect(page.sessionStorage.getItem('a')).toBe('1')
  })

  it('leaves the one of the browser when it works', () => {
    const { localStorage, sessionStorage } = window
    const page = { localStorage, sessionStorage }
    run(page)
    expect(page.localStorage).toBe(localStorage)
    expect(page.sessionStorage).toBe(sessionStorage)
  })
})
