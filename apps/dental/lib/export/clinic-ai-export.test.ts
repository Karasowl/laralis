import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)

import { fakeConvex, fakeConvexServer } from '@/tests/helpers/fake-convex'
import { countExportRecords, loadFullClinicData } from './clinic-ai-export'

const A = 'clinic-a'
const B = 'clinic-b'

beforeEach(() => {
  vi.restoreAllMocks()
  fakeConvex.reset()
  const rows: Record<string, Array<Record<string, unknown>>> = {
    clinics: [
      { id: A, name: 'Demo', workspace_id: 'w1', notification_settings: { sms: { twilio_auth_token: 'TWI', enabled: true } } },
    ],
    marketing_campaigns: [{ id: 'c1', clinic_id: A, name: 'Meta' }],
    services: [{ id: 'v1', clinic_id: A, name: 'Resina' }],
    service_supplies: [{ id: 'r1', service_id: 'v1' }, { id: 'r9', service_id: 'v9' }],
    patients: [
      { id: 'p1', clinic_id: A, first_name: 'Ana', campaign_id: 'c1' },
      { id: 'p9', clinic_id: B, first_name: 'Ajeno' },
    ],
    treatments: [{ id: 't1', clinic_id: A, patient_id: 'p1', service_id: 'v1' }],
    categories: [{ id: 'g1', name: 'Global' }, { id: 'g2', clinic_id: B, name: 'Ajena' }],
    custom_role_templates: [{ id: 'k1', workspace_id: 'w1' }, { id: 'k9', workspace_id: 'w9' }],
    clinic_google_calendar: [{ id: 'gc', clinic_id: A, access_token: 'T0K', refresh_token: 'R3F', calendar_id: 'cal' }],
    invitations: [{ id: 'i1', clinic_id: A, email: 'x@example.com', token: 'INV' }],
    push_subscriptions: [{ id: 'u1', clinic_id: A, endpoint: 'https://push', keys_p256dh: 'PPP', keys_auth: 'AAA' }],
  }
  Object.entries(rows).forEach(([table, list]) => fakeConvex.seed(table, list))
})

describe('full clinic export', () => {
  it('exports the records with their labels', async () => {
    const data = await loadFullClinicData(A)
    expect(countExportRecords(data)).toMatchObject({ clinic: 1, patients: 1, treatments: 1, services: 1, service_supplies: 1 })
    expect((data.patients as unknown[])[0]).toMatchObject({ campaign_name: 'Meta' })
    expect((data.treatments as unknown[])[0]).toMatchObject({ patient_name: 'Ana', service_name: 'Resina' })
  })

  it('contains nothing of another clinic or workspace', async () => {
    const text = JSON.stringify(await loadFullClinicData(A))
    for (const foreign of ['Ajen', B, 'r9', 'k9']) expect(text).not.toContain(foreign)
    expect(text).toContain('Global')
  })

  it('never contains credentials, at any depth', async () => {
    const text = JSON.stringify(await loadFullClinicData(A))
    for (const secret of ['T0K', 'R3F', 'INV', 'PPP', 'AAA', 'https://push', 'TWI']) expect(text).not.toContain(secret)
    expect(text).toContain('x@example.com')
  })

  it('fails instead of exporting an empty file when the source is down', async () => {
    vi.spyOn(fakeConvexServer, 'listConvexDocumentsByClinic').mockRejectedValueOnce(new Error('down'))
    await expect(loadFullClinicData(A)).rejects.toThrow('down')
    fakeConvex.reset()
    await expect(loadFullClinicData(A)).rejects.toThrow(/Clinic not found/)
  })
})
