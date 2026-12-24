import { beforeEach, describe, expect, it, vi } from 'vitest'

const convex = vi.hoisted(() => ({
  profiles: [] as Array<Record<string, any>>,
  accounts: [] as Array<Record<string, any>>,
  listConvexAccounts: vi.fn(async () => convex.accounts),
}))

vi.mock('@/lib/convex/server', () => ({
  getConvexDocumentByLegacyId: async (_table: string, id: string) => convex.profiles.find((row) => row.legacyId === id) ?? null,
  listConvexTable: async () => convex.profiles,
  listConvexAccounts: convex.listConvexAccounts,
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))

import { findAuthUserIdByEmail, getAuthUserProfileById, getAuthUserProfilesByIds } from './auth-user-profiles'

beforeEach(() => {
  vi.stubEnv('AUTH_BACKEND', 'convex')
  convex.listConvexAccounts.mockClear()
  convex.profiles = [
    { id: 'owner', legacyId: 'owner', email: 'owner@laralis.test', user_metadata: { full_name: 'Dueña' } },
    { id: 'k2', legacyId: 'k2', email: 'edited@laralis.test', user_metadata: { full_name: 'Nombre corregido' } },
  ]
  convex.accounts = [
    { _id: 'k0', legacyId: 'owner', email: 'owner@laralis.test', name: 'Nombre anterior' },
    { _id: 'k1', email: 'Paola@laralis.test', name: 'Paola Nueva' },
    { _id: 'k2', email: 'edited@laralis.test', name: 'Nombre del registro' },
  ]
})

describe('profiles of the team', () => {
  it('finds who registered in this system and has not edited their profile', async () => {
    const profiles = await getAuthUserProfilesByIds(['owner', 'k1', 'k2', 'nobody'])
    expect(profiles.get('owner')).toMatchObject({ full_name: 'Dueña', email: 'owner@laralis.test' })
    expect(profiles.get('k1')).toEqual({ full_name: 'Paola Nueva', email: 'Paola@laralis.test', avatar_url: null })
    expect(profiles.get('k2')).toMatchObject({ full_name: 'Nombre corregido' })
    expect(profiles.has('nobody')).toBe(false)
  })

  it('answers the same for one person', async () => {
    expect(await getAuthUserProfileById('k1')).toMatchObject({ full_name: 'Paola Nueva' })
    expect(await getAuthUserProfileById('k2')).toMatchObject({ full_name: 'Nombre corregido' })
    expect(await getAuthUserProfileById('nobody')).toBeNull()
  })

  it('finds them by email with the id of their membership', async () => {
    expect(await findAuthUserIdByEmail(' paola@LARALIS.test ')).toBe('k1')
    expect(await findAuthUserIdByEmail('owner@laralis.test')).toBe('owner')
    expect(await findAuthUserIdByEmail('nobody@laralis.test')).toBeNull()
  })

  it('does not read the accounts when everybody has a profile', async () => {
    await getAuthUserProfilesByIds(['owner', 'k2'])
    await getAuthUserProfileById('owner')
    expect(convex.listConvexAccounts).not.toHaveBeenCalled()
  })
})
