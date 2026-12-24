import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)

import { fakeConvex } from '@/tests/helpers/fake-convex'
import { resetClinic } from './reset-clinic'

describe('emptying a clinic', () => {
  beforeEach(() => {
    vi.stubEnv('CONVEX_AUTH_BRIDGE_SECRET', 'secret')
    fakeConvex.reset()
    fakeConvex.seed('clinics', [
      { id: 'a', workspace_id: 'ws', name: 'Centro', currency: 'MXN', booking_config: { enabled: true } },
      { id: 'b', workspace_id: 'ws', name: 'Norte', booking_config: { enabled: true } },
    ])
    for (const clinic of ['a', 'b']) {
      fakeConvex.seed('patients', [{ id: `patient-${clinic}`, clinic_id: clinic }])
      fakeConvex.seed('services', [{ id: `service-${clinic}`, clinic_id: clinic }])
      fakeConvex.seed('service_supplies', [{ id: `recipe-${clinic}`, service_id: `service-${clinic}` }])
      fakeConvex.seed('settings_time', [{ id: `time-${clinic}`, clinic_id: clinic }])
      fakeConvex.seed('clinic_users', [{ id: `member-${clinic}`, clinic_id: clinic }])
      fakeConvex.seed('clinic_snapshots', [{ id: `backup-${clinic}`, clinic_id: clinic }])
    }
  })

  it('empties only that clinic and keeps its team and backups', async () => {
    expect(await resetClinic('a')).toBe(4)

    for (const table of ['patients', 'services', 'service_supplies', 'settings_time']) {
      expect(fakeConvex.rows(table), table).toHaveLength(1)
    }
    expect(fakeConvex.rows('clinic_users')).toHaveLength(2)
    expect(fakeConvex.rows('clinic_snapshots')).toHaveLength(2)
    const [emptied, other] = fakeConvex.rows('clinics')
    expect(emptied).toMatchObject({ id: 'a', workspace_id: 'ws', name: 'Centro', currency: 'MXN' })
    expect(emptied).not.toHaveProperty('booking_config')
    expect(other.booking_config).toEqual({ enabled: true })
  })

  it('leaves the default sources ready to start again', async () => {
    await resetClinic('a')
    expect(fakeConvex.rows('patient_sources').every((source) => source.clinic_id === 'a')).toBe(true)
    expect(fakeConvex.rows('patient_sources').length).toBeGreaterThan(0)
  })

  it('changes nothing when it fails', async () => {
    const before = fakeConvex.dump()
    fakeConvex.failOnBatch(1)
    await expect(resetClinic('a')).rejects.toThrow('connection lost')
    expect(fakeConvex.dump()).toEqual(before)
  })
})
