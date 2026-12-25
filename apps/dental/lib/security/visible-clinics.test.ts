import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeConvex } from '@/tests/helpers/fake-convex'

const clinicMocks = vi.hoisted(() => ({
  selected: null as string | null,
  resolveClinicContext: vi.fn(),
  setClinicIdCookie: vi.fn(),
}))

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)
vi.mock('@/lib/clinic', () => ({
  getClinicIdFromCookies: () => clinicMocks.selected,
  resolveClinicContext: clinicMocks.resolveClinicContext,
  setClinicIdCookie: clinicMocks.setClinicIdCookie,
}))

import { ensureCurrentClinic, isWorkspaceVisible, listVisibleClinics, withFirst } from './visible-clinics'

const cookieStore = {} as never
const names = (clinics: Array<Record<string, unknown>>) => clinics.map((clinic) => clinic.name)

beforeEach(() => {
  vi.clearAllMocks()
  clinicMocks.selected = null
  fakeConvex.reset()
  fakeConvex.seed('workspaces', [{ id: 'ws', owner_id: 'owner' }])
  fakeConvex.seed('clinics', [
    { id: 'norte', workspace_id: 'ws', name: 'Norte', currency: 'USD' },
    {
      id: 'centro',
      workspace_id: 'ws',
      name: 'Centro',
      notification_settings: { sms: { twilio_auth_token: 'secret' } },
      booking_config: { enabled: true, api_key: 'secret' },
    },
    { id: 'cerrada', workspace_id: 'ws', name: 'Cerrada', is_active: false },
  ])
  fakeConvex.seed('workspace_users', [
    { id: '1', workspace_id: 'ws', user_id: 'assistant', is_active: true, allowed_clinics: ['centro'] },
    { id: '2', workspace_id: 'ws', user_id: 'manager', is_active: true, allowed_clinics: [] },
    { id: '3', workspace_id: 'ws', user_id: 'removed', is_active: false, allowed_clinics: [] },
  ])
  // The old table is not updated when somebody leaves the team.
  fakeConvex.seed('workspace_members', [{ id: '4', workspace_id: 'ws', user_id: 'removed', is_active: true }])
})

describe('listVisibleClinics', () => {
  it('shows each person only the clinics they can open', async () => {
    expect(names(await listVisibleClinics('owner', ['ws']))).toEqual(['Centro', 'Norte'])
    expect(names(await listVisibleClinics('manager', ['ws']))).toEqual(['Centro', 'Norte'])
    expect(names(await listVisibleClinics('assistant', ['ws']))).toEqual(['Centro'])
    expect(names(await listVisibleClinics('removed', ['ws']))).toEqual([])
  })

  it('never includes the keys of the connected services', async () => {
    const clinics = await listVisibleClinics('assistant', ['ws'])
    expect(JSON.stringify(clinics)).not.toContain('secret')
    expect(clinics[0]).toMatchObject({ id: 'centro', booking_config: { enabled: true } })
  })
})

describe('isWorkspaceVisible', () => {
  it('hides the workspace from who was removed from the team', async () => {
    const workspace = { id: 'ws', owner_id: 'owner' }
    expect(await isWorkspaceVisible('owner', workspace)).toBe(true)
    expect(await isWorkspaceVisible('assistant', workspace)).toBe(true)
    expect(await isWorkspaceVisible('removed', workspace)).toBe(false)
  })
})

describe('ensureCurrentClinic', () => {
  const clinics = [{ id: 'centro' }, { id: 'norte' }]

  it('keeps the selected clinic when it can be opened', async () => {
    clinicMocks.selected = 'norte'
    expect(await ensureCurrentClinic(cookieStore, clinics)).toBe('norte')
    expect(clinicMocks.resolveClinicContext).not.toHaveBeenCalled()
  })

  it('agrees with the other routes when nothing is selected yet', async () => {
    clinicMocks.resolveClinicContext.mockResolvedValue({ clinicId: 'norte', userId: 'owner' })
    expect(await ensureCurrentClinic(cookieStore, clinics)).toBe('norte')
    expect(clinicMocks.setClinicIdCookie).not.toHaveBeenCalled()
  })

  it('replaces a clinic that the person cannot open', async () => {
    clinicMocks.selected = 'ajena'
    clinicMocks.resolveClinicContext.mockResolvedValue({ clinicId: 'ajena', userId: 'assistant' })
    expect(await ensureCurrentClinic(cookieStore, clinics)).toBe('centro')
    expect(clinicMocks.setClinicIdCookie).toHaveBeenCalledWith('centro', cookieStore)
  })

  it('has nothing to select without clinics', async () => {
    clinicMocks.resolveClinicContext.mockResolvedValue({ error: { status: 403, message: 'no' } })
    expect(await ensureCurrentClinic(cookieStore, [])).toBeNull()
    expect(clinicMocks.setClinicIdCookie).not.toHaveBeenCalled()
  })
})

describe('withFirst', () => {
  it('moves one row to the start and keeps the order of the rest', () => {
    expect(withFirst([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 'c').map((row) => row.id)).toEqual(['c', 'a', 'b'])
    expect(withFirst([{ id: 'a' }], 'x').map((row) => row.id)).toEqual(['a'])
  })
})
