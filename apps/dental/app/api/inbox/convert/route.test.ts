// @vitest-environment node
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

let canSeePatients = true
vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)
vi.mock('@/lib/permissions/check', () => ({
  userHasPermission: async (_userId: string, _clinicId: string, permission: string) =>
    permission === 'patients.view' ? canSeePatients : true,
}))
vi.mock('@/lib/middleware/with-permission', () => ({
  withAllPermissions: (_permissions: string[], handler: (request: Request, context: object) => Promise<Response>) =>
    (request: Request) => handler(request, { clinicId: 'clinic', userId: 'u', workspaceId: 'w' }),
}))

import { fakeConvex } from '@/tests/helpers/fake-convex'
import { POST } from './route'

const CONVERSATION = '11111111-1111-4111-8111-111111111111'
const eva = { firstName: 'eva', lastName: 'Ruiz' }

async function convert(person: Record<string, unknown>) {
  const body = JSON.stringify({ conversationId: CONVERSATION, ...person })
  const response = await POST(new NextRequest('http://localhost/api/inbox/convert', { method: 'POST', body }))
  return { http: response.status, ...(await response.json()) }
}

const patients = () => fakeConvex.rows('patients').filter((row) => row.clinic_id === 'clinic')

beforeEach(() => {
  vi.stubEnv('CONVEX_AUTH_BRIDGE_SECRET', 'test')
  canSeePatients = true
  fakeConvex.reset()
  fakeConvex.seed('inbox_conversations', [{ id: CONVERSATION, clinic_id: 'clinic', status: 'pending' }])
  fakeConvex.seed('patients', [
    { id: 'p1', clinic_id: 'clinic', first_name: 'Eva', last_name: 'Ruíz', phone: '7221234567', email: 'eva@laralis.test' },
    { id: 'p9', clinic_id: 'other', first_name: 'Eva', last_name: 'Ruiz', phone: '5559999999' },
  ])
})

describe('making a patient of somebody with the name of another one', () => {
  it('says who has it, with their phone, and saves them once somebody says that it is another person', async () => {
    const answer = await convert(eva)
    expect(answer).toMatchObject({
      http: 409, code: 'DUPLICATE_PATIENT_NAME', data: { same_name: [{ name: 'Eva Ruíz', phone: '7221234567' }] },
    })
    expect(JSON.stringify(answer)).not.toContain('5559999999')
    expect(patients()).toHaveLength(1)

    const { http, data } = await convert({ ...eva, allowSameName: true })
    expect(http).toBe(200)
    expect(patients()).toHaveLength(2)
    expect(fakeConvex.rows('inbox_conversations')[0]).toMatchObject({ patient_id: data.patient.id })
  })

  it('does not give the phone to who may not see the patients', async () => {
    canSeePatients = false
    const answer = await convert(eva)
    expect(answer).toMatchObject({ http: 409, data: { same_name: [{ name: 'Eva Ruíz', phone: '' }] } })
    expect(JSON.stringify(answer)).not.toContain('7221234567')
  })

  it('gives the record of a contact that is a patient already only to who may see the patients', async () => {
    fakeConvex.seed('inbox_conversations', [{ id: CONVERSATION, clinic_id: 'clinic', status: 'pending', patient_id: 'p1' }])
    const record = { id: 'p1', first_name: 'Eva', last_name: 'Ruíz', phone: '7221234567' }
    expect(await convert(eva)).toMatchObject({ http: 200, data: { alreadyLinked: true, patient: record } })

    canSeePatients = false
    const { http, data } = await convert(eva)
    expect(http).toBe(200)
    expect(data).toMatchObject({ alreadyLinked: true, patient: { id: 'p1' } })
    expect(JSON.stringify(data)).not.toMatch(/Ru[ií]z|722/)
    expect(patients()).toHaveLength(1)
  })

  it('never shares an email, nor says whose it is', async () => {
    const answer = await convert({ firstName: 'Otra', email: 'EVA@laralis.test', allowSameName: true })
    expect(answer).toMatchObject({ http: 409, error: 'DUPLICATE_PATIENT_EMAIL' })
    expect(JSON.stringify(answer)).not.toMatch(/Ru[ií]z|722/)
    expect(patients()).toHaveLength(1)
  })
})
