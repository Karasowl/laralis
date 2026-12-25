import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const authGetUser = vi.fn()
  const rpc = vi.fn()
  const supabaseClient = {
    auth: { getUser: authGetUser },
    rpc,
  }

  return {
    authBackend: 'dual' as 'supabase' | 'dual' | 'convex',
    authGetUser,
    createClient: vi.fn(() => supabaseClient),
    getUserAccess: vi.fn(),
    getSignedInAccess: vi.fn(),
    getConvexSessionFromCookieStore: vi.fn(),
    rpc,
    shouldReturnConvexData: vi.fn(() => false),
    /** What the request brings besides its cookies */
    headers: new Headers(),
  }
})

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: () => mocks.headers }))

vi.mock('@/lib/auth/convex-session', () => ({
  getAuthBackend: () => mocks.authBackend,
  getConvexSessionFromCookieStore: mocks.getConvexSessionFromCookieStore,
  isConvexAuthEnabled: () => mocks.authBackend === 'dual' || mocks.authBackend === 'convex',
}))

vi.mock('@/lib/convex/server', () => ({
  convexUserHasClinicAccess: vi.fn(),
}))

vi.mock('@/lib/auth/request-access', () => ({
  getUserAccess: mocks.getUserAccess,
  getSignedInAccess: mocks.getSignedInAccess,
  isInvalidSessionError: (error: Error) => error.message.includes('Unauthenticated'),
}))

vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: mocks.shouldReturnConvexData,
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}))

vi.mock('@/lib/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: vi.fn(() => {
      throw new Error('Unexpected Supabase admin query')
    }),
  },
}))

import { resolveClinicContext, setClinicIdCookie } from '@/lib/clinic'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const CLINIC_ID = '22222222-2222-4222-8222-222222222222'
const OTHER_CLINIC_ID = '33333333-3333-4333-8333-333333333333'
const FOREIGN_CLINIC_ID = '44444444-4444-4444-8444-444444444444'
const session = { sub: USER_ID, email: 'qa@example.test', iat: 1, exp: 2 }

type ClinicCookieStore = Parameters<typeof resolveClinicContext>[0]['cookieStore']
type TestCookieStore = {
  delete: ReturnType<typeof vi.fn>
  get: ReturnType<typeof vi.fn>
  set: ReturnType<typeof vi.fn>
}

function createCookieStore(clinicId?: string) {
  const store = {
    delete: vi.fn(),
    get: vi.fn((name: string) => name === 'clinicId' && clinicId ? { value: clinicId } : undefined),
    set: vi.fn(),
  }
  return store as TestCookieStore & ClinicCookieStore
}

/** One workspace with two clinics, seen by its owner or by a member limited to some of them. */
function accessFor(member?: { allowed_clinics: string[]; is_active?: boolean }) {
  const rows = member ? [{ workspace_id: 'w1', role: 'editor', is_active: true, ...member }] : []
  return {
    userId: USER_ID,
    email: 'qa@example.test',
    userMetadata: {},
    workspaces: [{ id: 'w1', status: 'active', owner_id: member ? 'somebody-else' : USER_ID }],
    workspaceUsers: rows,
    workspaceMembers: member ? [{ workspace_id: 'w1', role: 'editor', is_active: true }] : [],
    clinicUsers: [],
    clinics: [CLINIC_ID, OTHER_CLINIC_ID].map((id) => ({ id, legacyId: id, workspace_id: 'w1', is_active: true })),
    roleGrants: [],
    customRoles: [],
  }
}

const noAccess = () => ({ ...accessFor(), workspaces: [], clinics: [] })

describe('resolveClinicContext auth backend selection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.headers = new Headers()
    mocks.authBackend = 'dual'
    mocks.getConvexSessionFromCookieStore.mockResolvedValue(null)
    mocks.getSignedInAccess.mockResolvedValue(null)
    mocks.shouldReturnConvexData.mockReturnValue(false)
    mocks.rpc.mockResolvedValue({ data: true, error: null })
  })

  it('uses a valid Convex session in dual mode without creating or calling Supabase', async () => {
    const cookieStore = createCookieStore()
    mocks.getConvexSessionFromCookieStore.mockResolvedValue(session)
    mocks.getUserAccess.mockResolvedValue(accessFor())

    const result = await resolveClinicContext({ requestedClinicId: CLINIC_ID, cookieStore })

    expect(result).toEqual({ clinicId: CLINIC_ID, userId: USER_ID })
    expect(mocks.getConvexSessionFromCookieStore).toHaveBeenCalledOnce()
    expect(mocks.createClient).not.toHaveBeenCalled()
    expect(mocks.authGetUser).not.toHaveBeenCalled()
  })

  it('keeps the Supabase fallback in dual mode when no valid Convex session exists', async () => {
    const cookieStore = createCookieStore()
    mocks.authGetUser.mockResolvedValue({
      data: { user: { id: USER_ID } },
      error: null,
    })

    const result = await resolveClinicContext({ requestedClinicId: CLINIC_ID, cookieStore })

    expect(result).toEqual({ clinicId: CLINIC_ID, userId: USER_ID })
    expect(mocks.getConvexSessionFromCookieStore).toHaveBeenCalledOnce()
    expect(mocks.getSignedInAccess).toHaveBeenCalledOnce()
    expect(mocks.createClient).toHaveBeenCalledOnce()
    expect(mocks.authGetUser).toHaveBeenCalledOnce()
    expect(mocks.rpc).toHaveBeenCalledWith('user_has_clinic_access', { clinic_id: CLINIC_ID })
  })

  it('uses a valid @convex-dev/auth identity in dual mode without Supabase', async () => {
    const cookieStore = createCookieStore()
    mocks.getSignedInAccess.mockResolvedValue(accessFor())

    const result = await resolveClinicContext({ requestedClinicId: CLINIC_ID, cookieStore })

    expect(result).toEqual({ clinicId: CLINIC_ID, userId: USER_ID })
    expect(mocks.getConvexSessionFromCookieStore).toHaveBeenCalledOnce()
    expect(mocks.getSignedInAccess).toHaveBeenCalledOnce()
    expect(mocks.createClient).not.toHaveBeenCalled()
    expect(mocks.authGetUser).not.toHaveBeenCalled()
  })

  it('keeps pure Supabase mode independent from Convex session lookup', async () => {
    const cookieStore = createCookieStore()
    mocks.authBackend = 'supabase'
    mocks.authGetUser.mockResolvedValue({
      data: { user: { id: USER_ID } },
      error: null,
    })

    const result = await resolveClinicContext({ requestedClinicId: CLINIC_ID, cookieStore })

    expect(result).toEqual({ clinicId: CLINIC_ID, userId: USER_ID })
    expect(mocks.getConvexSessionFromCookieStore).not.toHaveBeenCalled()
    expect(mocks.createClient).toHaveBeenCalledOnce()
    expect(mocks.authGetUser).toHaveBeenCalledOnce()
  })

  it('returns unauthorized when neither Convex nor Supabase authenticates the request', async () => {
    const cookieStore = createCookieStore()
    mocks.authGetUser.mockResolvedValue({
      data: { user: null },
      error: new Error('Invalid Supabase session'),
    })

    const result = await resolveClinicContext({ cookieStore })

    expect(result).toEqual({ error: { status: 401, message: 'Unauthorized' } })
    expect(mocks.createClient).toHaveBeenCalledOnce()
    expect(mocks.authGetUser).toHaveBeenCalledOnce()
    expect(mocks.getUserAccess).not.toHaveBeenCalled()
  })

  it('does not fall back to Supabase when a valid Convex session lacks clinic access', async () => {
    const cookieStore = createCookieStore(CLINIC_ID)
    mocks.getConvexSessionFromCookieStore.mockResolvedValue(session)
    mocks.getUserAccess.mockResolvedValue(noAccess())

    const result = await resolveClinicContext({ requestedClinicId: CLINIC_ID, cookieStore })

    expect(result).toEqual({ error: { status: 403, message: 'Clinic access denied' } })
    expect(cookieStore.delete).toHaveBeenCalledWith('clinicId')
    expect(mocks.createClient).not.toHaveBeenCalled()
    expect(mocks.authGetUser).not.toHaveBeenCalled()
  })

  it('keeps the legacy Convex identity fallback in pure Convex mode', async () => {
    const cookieStore = createCookieStore()
    mocks.authBackend = 'convex'
    mocks.getSignedInAccess.mockResolvedValue(accessFor())

    const result = await resolveClinicContext({ requestedClinicId: CLINIC_ID, cookieStore })

    expect(result).toEqual({ clinicId: CLINIC_ID, userId: USER_ID })
    expect(mocks.getSignedInAccess).toHaveBeenCalledOnce()
    expect(mocks.createClient).not.toHaveBeenCalled()
    expect(mocks.authGetUser).not.toHaveBeenCalled()
  })
})

describe('resolveClinicContext active clinic', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.headers = new Headers()
    mocks.authBackend = 'convex'
    mocks.getConvexSessionFromCookieStore.mockResolvedValue(null)
    mocks.getSignedInAccess.mockResolvedValue(accessFor())
  })

  const denied = { error: { status: 403, message: 'Clinic access denied' } }

  it('refuses a clinic outside the ones allowed to the member and keeps the active one', async () => {
    mocks.getSignedInAccess.mockResolvedValue(accessFor({ allowed_clinics: [CLINIC_ID] }))
    const cookieStore = createCookieStore(CLINIC_ID)

    expect(await resolveClinicContext({ requestedClinicId: OTHER_CLINIC_ID, cookieStore })).toEqual(denied)
    expect(cookieStore.set).not.toHaveBeenCalled()
    expect(cookieStore.delete).not.toHaveBeenCalled()
    expect(await resolveClinicContext({ cookieStore })).toEqual({ clinicId: CLINIC_ID, userId: USER_ID })
  })

  it('refuses the clinic of somebody else instead of answering with another one', async () => {
    const cookieStore = createCookieStore(CLINIC_ID)
    expect(await resolveClinicContext({ requestedClinicId: FOREIGN_CLINIC_ID, cookieStore })).toEqual(denied)
  })

  it('refuses everything to a member who was removed, even with a row in the legacy table', async () => {
    mocks.getSignedInAccess.mockResolvedValue(accessFor({ allowed_clinics: [], is_active: false }))
    const cookieStore = createCookieStore(CLINIC_ID)
    expect(await resolveClinicContext({ cookieStore })).toEqual(denied)
    expect(cookieStore.delete).toHaveBeenCalledWith('clinicId')
  })

  it('works on the requested clinic without changing the one chosen on screen', async () => {
    const cookieStore = createCookieStore(CLINIC_ID)
    expect(await resolveClinicContext({ requestedClinicId: OTHER_CLINIC_ID, cookieStore })).toEqual({
      clinicId: OTHER_CLINIC_ID,
      userId: USER_ID,
    })
    expect(cookieStore.set).not.toHaveBeenCalled()
  })

  it('works in the clinic that a tab names, and leaves the cookie to the tab in use', async () => {
    const cookieStore = createCookieStore(CLINIC_ID)
    mocks.headers = new Headers({ 'x-clinic-id': OTHER_CLINIC_ID })
    expect(await resolveClinicContext({ cookieStore })).toEqual({ clinicId: OTHER_CLINIC_ID, userId: USER_ID })
    // What the address or the form say is more exact
    expect(await resolveClinicContext({ requestedClinicId: CLINIC_ID, cookieStore })).toEqual({
      clinicId: CLINIC_ID,
      userId: USER_ID,
    })

    mocks.headers = new Headers({ 'x-clinic-id': FOREIGN_CLINIC_ID })
    expect(await resolveClinicContext({ cookieStore })).toEqual(denied)
    expect(await resolveClinicContext({ cookieStore, canMove: true })).toEqual(denied)
    expect(cookieStore.set).not.toHaveBeenCalled()
    expect(cookieStore.delete).not.toHaveBeenCalled()
  })

  it('remembers the clinic of someone who had none, or had one without access', async () => {
    for (const current of [undefined, FOREIGN_CLINIC_ID]) {
      const cookieStore = createCookieStore(current)
      expect(await resolveClinicContext({ cookieStore })).toEqual({ clinicId: CLINIC_ID, userId: USER_ID })
      expect(cookieStore.set).toHaveBeenCalledWith('clinicId', CLINIC_ID, expect.anything())
    }
  })

  it('refuses to work on another clinic when the one on screen was taken from the person', async () => {
    mocks.getSignedInAccess.mockResolvedValue(accessFor({ allowed_clinics: [OTHER_CLINIC_ID] }))
    const cookieStore = createCookieStore(CLINIC_ID)
    expect(await resolveClinicContext({ cookieStore })).toEqual(denied)
    // Naming a clinic does not make the server forget it: the next save would fall in another one.
    expect(await resolveClinicContext({ requestedClinicId: CLINIC_ID, cookieStore })).toEqual(denied)
    expect(await resolveClinicContext({ requestedClinicId: OTHER_CLINIC_ID, cookieStore })).toEqual({
      clinicId: OTHER_CLINIC_ID,
      userId: USER_ID,
    })
    expect(cookieStore.set).not.toHaveBeenCalled()
    expect(cookieStore.delete).not.toHaveBeenCalled()

    // Only the answer that tells the screen which clinic it is may move it.
    expect(await resolveClinicContext({ cookieStore, canMove: true })).toEqual({
      clinicId: OTHER_CLINIC_ID,
      userId: USER_ID,
    })
    expect(cookieStore.set).toHaveBeenCalledWith('clinicId', OTHER_CLINIC_ID, expect.anything())
  })

  it('does not repeat the cookie that the browser already changed, because it could undo a newer choice', () => {
    const chosen = createCookieStore(CLINIC_ID)
    setClinicIdCookie(CLINIC_ID, chosen)
    expect(chosen.set).not.toHaveBeenCalled()

    setClinicIdCookie(OTHER_CLINIC_ID, chosen)
    expect(chosen.set).toHaveBeenCalledWith('clinicId', OTHER_CLINIC_ID, expect.objectContaining({ httpOnly: false }))
  })

  it('says that the session expired, and does not confuse it with Convex being down', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.getSignedInAccess.mockRejectedValue(new Error('{"code":"Unauthenticated"}'))
    expect(await resolveClinicContext({ cookieStore: createCookieStore() })).toEqual({
      error: { status: 401, message: 'Unauthorized' },
    })
    mocks.getSignedInAccess.mockRejectedValue(new Error('fetch failed'))
    expect(await resolveClinicContext({ cookieStore: createCookieStore() })).toEqual({
      error: { status: 503, message: 'Service unavailable' },
    })
    errorLog.mockRestore()
  })
})
