import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)

import { fakeConvex } from '@/tests/helpers/fake-convex'
import {
  accessKey,
  calendarStatus,
  chooseCalendar,
  clinicOfConnection,
  disconnect,
  readConnection,
  saveTokens,
  startedConnection,
} from './calendar-connection'

const tokens = { access_token: 'KEY', refresh_token: 'RENEW', expires_at: Date.now() + 3_600_000 }

describe('the Google Calendar of a clinic', () => {
  beforeEach(() => fakeConvex.reset())
  afterEach(() => vi.unstubAllGlobals())

  it('is connected only once a calendar is chosen, and shows no key', async () => {
    await saveTokens('a', tokens, 'dra@laralis.test')
    expect(calendarStatus(await readConnection('a')).connected).toBe(false)
    await chooseCalendar((await readConnection('a'))!, 'citas')
    const status = calendarStatus(await readConnection('a'))
    expect(status).toMatchObject({ connected: true, config: { calendar_id: 'citas', connected_email: 'dra@laralis.test' } })
    expect(JSON.stringify(status)).not.toMatch(/KEY|RENEW/)
  })

  it('keeps one connection for each clinic and removes only that one', async () => {
    await saveTokens('a', tokens, 'one@laralis.test')
    await saveTokens('a', tokens, 'two@laralis.test')
    await saveTokens('b', tokens, 'other@laralis.test')
    expect(fakeConvex.rows('clinic_google_calendar')).toHaveLength(2)
    await disconnect('a')
    expect(await readConnection('a')).toBeNull()
    expect((await readConnection('b'))?.connected_email).toBe('other@laralis.test')
  })

  it('renews a key that is about to expire and stores the new one', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id')
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ access_token: 'NEW', expires_in: 3600 }))))
    await saveTokens('a', { ...tokens, expires_at: Date.now() + 1000 }, 'dra@laralis.test')
    expect(await accessKey((await readConnection('a'))!)).toBe('NEW')
    expect(await accessKey((await readConnection('a'))!)).toBe('NEW')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('does not accept a connection that this browser did not start', () => {
    const cookie = startedConnection('abc', 'clinic-1')
    expect(clinicOfConnection('abc', cookie)).toBe('clinic-1')
    expect(clinicOfConnection('other', cookie)).toBeNull()
    expect(clinicOfConnection('abc', undefined)).toBeNull()
    expect(clinicOfConnection(null, cookie)).toBeNull()
  })
})
