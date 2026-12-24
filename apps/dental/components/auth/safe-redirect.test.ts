import { describe, expect, it } from 'vitest'
import { safeRedirect, withRedirect } from './safe-redirect'

describe('safeRedirect', () => {
  it('goes back to the page the person wanted', () => {
    expect(safeRedirect('/invite/abc123')).toBe('/invite/abc123')
    expect(safeRedirect('/treatments?period=2026-05')).toBe('/treatments?period=2026-05')
  })

  it.each([null, undefined, '', 'patients', 'https://malo.test', '//malo.test', '/\\malo.test', '/\t/malo.test', 'javascript:alert(1)'])(
    'opens the home page for %j',
    (target) => {
      expect(safeRedirect(target)).toBe('/')
    }
  )

  it.each(['/auth/login', '/setup/cancel', '/api/auth/force-logout'])('does not send the person back to %s, that would sign them out again', (target) => {
    expect(safeRedirect(target)).toBe('/')
  })
})

describe('withRedirect', () => {
  it('keeps the page the person wanted while they create an account', () => {
    expect(withRedirect('/auth/register', '/invite/abc')).toBe('/auth/register?redirectTo=%2Finvite%2Fabc')
    expect(withRedirect('/auth/verify-email?email=a%40b.test', '/invite/abc')).toBe('/auth/verify-email?email=a%40b.test&redirectTo=%2Finvite%2Fabc')
  })

  it('adds nothing when there is no page or it belongs to another site', () => {
    expect(withRedirect('/auth/register', null)).toBe('/auth/register')
    expect(withRedirect('/auth/register', 'https://malo.test')).toBe('/auth/register')
  })
})
