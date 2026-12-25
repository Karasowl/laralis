import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { store } = vi.hoisted(() => ({ store: { value: undefined as Record<string, unknown> | undefined } }))
vi.mock('next/headers', () => ({ cookies: () => ({}) }))
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser: async () => ({ user: { id: 'owner' } }) }))
vi.mock('@/lib/security/user-settings', () => ({
  readUserSetting: async () => store.value,
  writeUserSetting: async (_user: string, _key: string, value: Record<string, unknown>) => { store.value = value },
}))

import { GET, PUT } from './route'

const put = (body: unknown) =>
  PUT(new NextRequest('http://localhost/api/settings/preferences', { method: 'PUT', body: JSON.stringify(body) }))
const before = { locale: 'es', theme: 'light', timezone: 'America/Tijuana', notifications: { email: false, sms: true, push: true } }

beforeEach(() => {
  store.value = { ...before }
})

describe('/api/settings/preferences', () => {
  it('keeps the time zone and the alerts that were stored when the screen does not send them', async () => {
    expect((await put({ locale: 'en', theme: 'dark' })).status).toBe(200)
    expect(store.value).toEqual({ ...before, locale: 'en', theme: 'dark' })
    expect((await (await GET()).json()).data).toEqual({ ...before, locale: 'en', theme: 'dark' })
  })

  it('stores the preferences of somebody who had none', async () => {
    store.value = undefined
    expect((await put({ locale: 'es', theme: 'system' })).status).toBe(200)
    expect(store.value).toEqual({ locale: 'es', theme: 'system' })
  })

  it('still accepts the whole form of a tab that was already open, and refuses a wrong value', async () => {
    expect((await put({ ...before, timezone: 'America/Merida' })).status).toBe(200)
    expect(store.value).toEqual({ ...before, timezone: 'America/Merida' })
    expect((await put({ locale: 'en', theme: 'dark', timezone: 'Nowhere' })).status).toBe(400)
    expect((await put({ theme: 'dark' })).status).toBe(400)
    expect(store.value).toEqual({ ...before, timezone: 'America/Merida' })
  })
})
