import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getFunctionName } from 'convex/server'
import { NextRequest, NextResponse } from 'next/server'

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)

import { fakeConvex, fakeConvexServer } from '@/tests/helpers/fake-convex'
import { createConvexSessionToken } from '@/lib/auth/convex-session'
import { hashPasswordForBridge } from '@/lib/auth/password-bridge'
import {
  accountContents,
  changePassword,
  checkPassword as checkPasswordFrom,
  closeOtherSessions,
  deleteAccount,
  saveProfile,
  sessionWithProfile,
} from './account'
import { clearSessionCookies } from './session-cookies'

const EMAIL = 'dra@laralis.test'
const checkPassword = (email: string, password: string) =>
  checkPasswordFrom(new NextRequest('http://localhost/'), email, password)
const rowBatch = fakeConvexServer.getConvexHttpClient()

/** Convex with the accounts of the test and, when it exists, the password of the previous system. */
function connect(answers: Record<string, unknown>) {
  const calls: Array<[string, Record<string, unknown>]> = []
  const run = async (reference: never, args: Record<string, unknown>) => {
    const name = getFunctionName(reference)
    if (name === 'rowBatch:apply') return rowBatch.mutation(reference, args as never)
    calls.push([name, args])
    const answer = answers[name]
    if (answer instanceof Error) throw answer
    return typeof answer === 'function' ? answer(args) : answer
  }
  vi.spyOn(fakeConvexServer, 'getConvexHttpClient').mockReturnValue({ query: run, mutation: run, action: run } as never)
  return calls
}

describe('the account of the signed-in person', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.stubEnv('CONVEX_AUTH_BRIDGE_SECRET', 'secret')
    vi.stubEnv('DATA_READ_BACKEND', 'convex')
    fakeConvex.reset()
  })

  it('accepts the password of either system, and says when there were too many attempts', async () => {
    const previous = { supabaseUserId: 'u', ...(await hashPasswordForBridge('vieja')) }
    connect({ 'account:checkPassword': 'WRONG', 'authBridge:credentialByEmail': previous })
    expect(await checkPassword(EMAIL, 'vieja')).toBe('OK')
    expect(await checkPassword(EMAIL, 'otra')).toBe('WRONG')
    connect({ 'account:checkPassword': 'OK' })
    expect(await checkPassword(EMAIL, 'nueva')).toBe('OK')
    const calls = connect({ 'account:checkPassword': 'TOO_MANY', 'authBridge:credentialByEmail': previous })
    expect(await checkPassword(EMAIL, 'vieja')).toBe('TOO_MANY')
    expect(calls).toHaveLength(1)
  })

  it('does not let anybody guess the password of the previous system without end', async () => {
    const previous = { supabaseUserId: 'u', ...(await hashPasswordForBridge('vieja')) }
    connect({ 'account:checkPassword': 'NONE', 'authBridge:credentialByEmail': previous })
    const answers = []
    for (let attempt = 0; attempt < 21; attempt += 1) answers.push(await checkPassword('otra@laralis.test', 'mala'))
    expect(new Set(answers.slice(0, 20))).toEqual(new Set(['WRONG']))
    expect(answers[20]).toBe('TOO_MANY')
    expect(await checkPassword(EMAIL, 'vieja')).toBe('OK')
  })

  it('says whether all the other sessions were closed', async () => {
    connect({ 'account:closeSessions': true, 'authBridge:credentialByEmail': null })
    expect(await closeOtherSessions(EMAIL)).toBe(true)
    connect({ 'account:closeSessions': false, 'authBridge:credentialByEmail': { supabaseUserId: 'u' } })
    expect(await closeOtherSessions(EMAIL)).toBe(false)
  })

  it('changes the password in both systems, so the old one opens no door', async () => {
    const previous = { supabaseUserId: 'u', userMetadata: { full_name: 'Dra' }, ...(await hashPasswordForBridge('vieja')) }
    const calls = connect({ 'authBridge:credentialByEmail': previous, 'account:closeSessions': true })
    await changePassword(EMAIL, 'nueva', 'this-session')
    const saved = calls.find(([name]) => name === 'authBridge:upsertPasswordCredential')![1]
    expect(saved).toMatchObject({ supabaseUserId: 'u', userMetadata: { full_name: 'Dra' } })
    expect(saved.passwordHash).not.toBe(previous.passwordHash)
    expect(calls.at(-1)).toEqual(['account:closeSessions', { secret: 'secret', email: EMAIL, newPassword: 'nueva', keepSessionId: 'this-session' }])
  })

  it('keeps what it does not know of the profile and creates it when there was none', async () => {
    connect({ 'authBridge:credentialByEmail': null })
    fakeConvex.seed('supabase_auth_users', [{ id: 'u', email: EMAIL, user_metadata: { role: 'owner', full_name: 'Antes' } }])
    const profile = { first_name: 'Ana', last_name: 'Ruiz', phone: '55' }
    expect(await saveProfile({ id: 'u', email: EMAIL }, profile)).toEqual({ role: 'owner', ...profile, full_name: 'Ana Ruiz' })
    await saveProfile({ id: 'new', email: 'new@laralis.test' }, profile)
    expect(fakeConvex.rows('supabase_auth_users').find((row) => row.id === 'new')).toMatchObject({ email: 'new@laralis.test' })
  })

  describe('deleting it', () => {
    beforeEach(() => {
      fakeConvex.seed('workspaces', [{ id: 'mine', owner_id: 'u', name: 'Mío' }, { id: 'other', owner_id: 'x', name: 'Ajeno' }])
      fakeConvex.seed('clinics', [{ id: 'a', workspace_id: 'mine' }, { id: 'b', workspace_id: 'other' }])
      fakeConvex.seed('patients', [{ id: 'p', clinic_id: 'a' }, { id: 'q', clinic_id: 'b' }])
      fakeConvex.seed('workspace_users', [
        { id: '1', workspace_id: 'mine', user_id: 'u', is_active: true },
        { id: '2', workspace_id: 'mine', user_id: 'assistant', is_active: true },
        { id: '3', workspace_id: 'mine', user_id: 'gone', is_active: false },
        { id: '4', workspace_id: 'other', user_id: 'u', is_active: true },
      ])
    })

    it('shows what is lost: only what is theirs', async () => {
      expect(await accountContents('u')).toEqual([{ id: 'mine', name: 'Mío', clinics: 1, patients: 1, teammates: 1 }])
    })

    it('deletes their workspaces and nothing of the others', async () => {
      const calls = connect({ 'account:remove': 0 })
      await deleteAccount('u')
      expect(calls.map(([name, args]) => [name, args.dryRun])).toEqual([['account:remove', true], ['account:remove', false]])
      expect(fakeConvex.dump()).toMatchObject({ workspaces: [{ id: 'other' }], clinics: [{ id: 'b' }], patients: [{ id: 'q' }] })
      expect(fakeConvex.rows('workspace_users').map((row) => row.id)).toEqual(['4'])
    })

    it('touches nothing when the account itself could not be deleted afterwards', async () => {
      const before = fakeConvex.dump()
      connect({ 'account:remove': new Error('Could not find public function') })
      await expect(deleteAccount('u')).rejects.toThrow('Could not find')
      expect(fakeConvex.dump()).toEqual(before)
    })
  })

  it('signs the browser out of the protected cookies too', () => {
    const lines = clearSessionCookies(NextResponse.json({})).headers.getSetCookie()
    const token = lines.find((line) => line.startsWith('__Host-__convexAuthJWT='))
    expect(token).toMatch(/Max-Age=0/)
    expect(token).toMatch(/Secure/)
    expect(lines.find((line) => line.startsWith('laralis_remember='))).toMatch(/Max-Age=0/)
  })

  describe('a session of the previous system, when the profile is saved', () => {
    const savedIn = async (session: { endsWithBrowser?: boolean }) => {
      vi.stubEnv('CONVEX_AUTH_SESSION_SECRET', 'session-secret')
      const token = await createConvexSessionToken({ sub: 'u', email: EMAIL, ...session }, 'session-secret', 3600)
      const cookies = { get: () => ({ value: token }) } as unknown as Parameters<typeof sessionWithProfile>[0]
      return sessionWithProfile(cookies, { full_name: 'Ana' })
    }

    it('keeps the date it already had', async () => {
      const { maxAge } = (await savedIn({}))!
      expect(maxAge).toBeGreaterThan(3590)
      expect(maxAge).toBeLessThanOrEqual(3600)
    })

    it('still ends with the browser if nobody asked to be remembered', async () => {
      const session = await savedIn({ endsWithBrowser: true })
      expect(session?.value).toBeTruthy()
      expect(session?.maxAge).toBeUndefined()
    })
  })
})
