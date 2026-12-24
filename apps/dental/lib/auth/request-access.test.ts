import { getFunctionName } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  mutation: vi.fn(),
  request: null as object | null,
  token: 'token-a' as string | undefined,
  clients: [] as string[],
}))

vi.mock('next/headers', () => ({
  cookies: () => {
    if (!mocks.request) throw new Error('cookies was called outside a request scope')
    return mocks.request
  },
}))
vi.mock('@convex-dev/auth/nextjs/server', () => ({ convexAuthNextjsToken: async () => mocks.token }))
vi.mock('@/lib/convex/client', () => ({
  getConvexBridgeSecret: () => 'secret',
  getConvexHttpClient: () => ({ query: mocks.query, mutation: mocks.mutation }),
  createSignedInConvexClient: (token: string) => {
    mocks.clients.push(token)
    return { query: (fn: unknown, args: object) => mocks.query(fn, { ...args, token }) }
  },
}))

import { convexUserHasPermission, getConvexAuthUserLegacyId, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { forgetMissingFunctions } from '@/lib/convex/deployed'
import { getSignedInAccess, getUserAccess, isInvalidSessionError } from './request-access'

const accessOf = (userId: string, role = 'editor') => ({
  userId,
  email: `${userId}@laralis.test`,
  userMetadata: {},
  workspaces: [{ id: 'w1', owner_id: 'somebody' }],
  workspaceUsers: [{ workspace_id: 'w1', role, is_active: true, allowed_clinics: [] }],
  workspaceMembers: [],
  clinicUsers: [],
  clinics: [{ id: 'a', legacyId: 'a', workspace_id: 'w1', is_active: true }],
  roleGrants: [{ role: 'editor', scope: 'workspace', allowed: ['patients.view'], denied: ['patients.delete'] }],
  customRoles: [],
})
const names = () => mocks.query.mock.calls.map(([fn]) => getFunctionName(fn))
const newRequest = () => (mocks.request = {})

beforeEach(() => {
  mocks.query.mockReset()
  mocks.mutation.mockReset()
  mocks.query.mockImplementation(async (_fn, args) => accessOf(args.userId ?? (args.token === 'token-a' ? 'ana' : 'luis')))
  mocks.token = 'token-a'
  mocks.clients = []
  forgetMissingFunctions()
  newRequest()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('access of a request', () => {
  it('asks Convex once for the session and every permission', async () => {
    expect(await getConvexAuthUserLegacyId()).toEqual({ legacyId: 'ana', email: 'ana@laralis.test' })
    const answers = await Promise.all(
      ['patients.view', 'patients.delete', 'patients.view'].map((permission) => convexUserHasPermission('ana', 'a', permission))
    )
    expect(answers).toEqual([true, false, true])
    expect(names()).toEqual(['lib/access:forRequest'])
  })

  it('never carries an answer over to another request or to another person', async () => {
    expect((await getSignedInAccess())?.userId).toBe('ana')
    newRequest()
    mocks.token = 'token-b'
    expect((await getSignedInAccess())?.userId).toBe('luis')
    newRequest()
    mocks.token = undefined
    expect(await getSignedInAccess()).toBeNull()

    // The same person loses the role between two requests: the second one already says no.
    newRequest()
    expect(await convexUserHasPermission('ana', 'a', 'patients.view')).toBe(true)
    mocks.query.mockResolvedValue({ ...accessOf('ana'), workspaceUsers: [] })
    newRequest()
    expect(await convexUserHasPermission('ana', 'a', 'patients.view')).toBe(false)
  })

  it('keeps nothing outside of a request', async () => {
    mocks.request = null
    await getUserAccess('ana')
    await getUserAccess('ana')
    expect(mocks.query).toHaveBeenCalledTimes(2)
  })

  it('reads again after the request changes a membership, and only then', async () => {
    mocks.mutation.mockResolvedValue({ updated: true })
    await getUserAccess('ana')
    await patchConvexDocumentByLegacyId('patients', 'p1', { phone: '1' })
    await getUserAccess('ana')
    expect(mocks.query).toHaveBeenCalledTimes(1)
    await patchConvexDocumentByLegacyId('workspace_users', 'm1', { role: 'viewer' })
    await getUserAccess('ana')
    expect(mocks.query).toHaveBeenCalledTimes(2)
  })

  it('does not remember a failure', async () => {
    mocks.query.mockRejectedValueOnce(new TypeError('fetch failed')).mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(getUserAccess('ana')).rejects.toThrow('fetch failed')
    expect((await getUserAccess('ana')).userId).toBe('ana')
  })
})

describe('with a Convex deployment that does not have the new query', () => {
  beforeEach(() => {
    mocks.query.mockImplementation(async (fn) => {
      switch (getFunctionName(fn)) {
        case 'authMigration:currentUserLegacyId':
          return { legacyId: 'ana', email: 'ana@laralis.test' }
        case 'authBridge:contextForUser':
          return {
            user: { email: 'ana@laralis.test' },
            workspaces: [],
            workspaceUsers: [{ workspace_id: 'w1', user_id: 'ana', role: 'editor', is_active: true, allowed_clinics: ['a'] }],
            workspaceMembers: [],
            clinicUsers: [],
            clinics: ['a', 'b'].map((id) => ({
              id, legacyId: id, workspace_id: 'w1', name: 'Centro', notification_settings: { sms: { twilio_auth_token: 'key' } },
            })),
            rolePermissions: [{ role: 'editor', scope: 'workspace', resource: 'patients', action: 'view', allowed: true }],
          }
        case 'migration:listTable':
          return []
        case 'migration:findByLegacyId':
          return { id: 'w1', owner_id: 'somebody', name: 'Consultorio' }
        default:
          throw new Error('[Request ID: 1] Server Error')
      }
    })
  })

  it('leaves out the keys that send messages, which the previous one does answer', async () => {
    const access = await getUserAccess('ana')
    expect(access.clinics[0]).toEqual({ id: 'a', legacyId: 'a', workspace_id: 'w1', name: 'Centro' })
    expect(JSON.stringify(access)).not.toContain('twilio')
  })

  it('decides the same with the previous one', async () => {
    expect(await getConvexAuthUserLegacyId()).toEqual({ legacyId: 'ana', email: 'ana@laralis.test' })
    expect(await convexUserHasPermission('ana', 'a', 'patients.view')).toBe(true)
    expect(await convexUserHasPermission('ana', 'a', 'patients.delete')).toBe(false)
    expect(await convexUserHasPermission('ana', 'b', 'patients.view')).toBe(false)
  })
})

describe('isInvalidSessionError', () => {
  it('tells an expired session from a server that does not answer', () => {
    expect(isInvalidSessionError(new Error('{"code":"Unauthenticated","message":"Could not verify OIDC token claim."}'))).toBe(true)
    expect(isInvalidSessionError(new Error('{"code":"InvalidAuthHeader","message":"Could not parse JWT payload."}'))).toBe(true)
    expect(isInvalidSessionError(new TypeError('fetch failed'))).toBe(false)
  })

  it('knows that nobody is signed in, whoever says it', async () => {
    const { AuthSessionMissingError } = await import('@supabase/supabase-js')
    expect(isInvalidSessionError(new Error('Auth session missing'))).toBe(true)
    expect(isInvalidSessionError(new AuthSessionMissingError())).toBe(true)
  })
})
