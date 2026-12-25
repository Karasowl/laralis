import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/convex/server', async () => (await import('@/tests/helpers/fake-convex')).fakeConvexServer)

import { fakeConvex, fakeConvexServer } from '@/tests/helpers/fake-convex'
import { convertLead, findConversation, listConversations, listMessages, storeReply } from './store'

const read = async (id = 'c1') => {
  const found = await findConversation(id, 'clinic')
  if ('error' in found) throw new Error(String(found.error.status))
  return found.conversation
}

describe('the inbox on Convex', () => {
  beforeEach(() => {
    vi.stubEnv('CONVEX_AUTH_BRIDGE_SECRET', 'test')
    fakeConvex.reset()
    fakeConvex.seed('inbox_conversations', [
      // 19:00 of the 5th in Mexico.
      { id: 'c1', clinic_id: 'clinic', lead_id: 'l1', campaign_id: 'k1', status: 'bot', last_message_at: '2026-05-06T01:00:00Z', created_at: '2026-05-06T01:00:00Z' },
      { id: 'c2', clinic_id: 'clinic', patient_id: 'p9', status: 'pending', last_message_at: '2026-05-07T01:00:00Z' },
      { id: 'c3', clinic_id: 'other', lead_id: 'l1', status: 'bot' },
    ])
    fakeConvex.seed('leads', [{ id: 'l1', clinic_id: 'clinic', full_name: 'Eva', phone: '55', email: 'eva@laralis.test', campaign_id: 'k1', status: 'new', created_at: '2026-05-06T01:00:00Z' }])
    fakeConvex.seed('marketing_campaigns', [{ id: 'k1', clinic_id: 'clinic', name: 'Mayo' }])
    // The conversation points to a patient of another clinic: its data must not come out.
    fakeConvex.seed('patients', [{ id: 'p9', clinic_id: 'other', first_name: 'Ajena' }])
    fakeConvex.seed('inbox_messages', [
      { id: 'm2', conversation_id: 'c1', content: 'segundo', created_at: '2026-05-06T01:00:02Z' },
      { id: 'm1', conversation_id: 'c1', content: 'primero', created_at: '2026-05-06T01:00:01Z' },
      { id: 'm3', conversation_id: 'c3', content: 'ajeno', created_at: '2026-05-06T01:00:03Z' },
    ])
  })

  it('lists only the conversations of the clinic, newest first, with their names', async () => {
    const list = await listConversations('clinic')
    expect(list.map((row) => row.id)).toEqual(['c2', 'c1'])
    expect(list[1]).toMatchObject({ leads: { full_name: 'Eva' }, marketing_campaigns: { name: 'Mayo' }, patients: null })
    expect(JSON.stringify(list)).not.toContain('Ajena')
    expect((await listMessages('c1')).map((row) => row.content)).toEqual(['primero', 'segundo'])
    await expect(read('c3')).rejects.toThrow('403')
  })

  it('says the name of the patient and nothing else of them', async () => {
    fakeConvex.seed('patients', [{ id: 'p9', clinic_id: 'clinic', first_name: 'Rosa', last_name: 'Gil', phone: '7220000001', email: 'rosa@laralis.test' }])
    expect((await listConversations('clinic'))[0].patients).toEqual({ id: 'p9', first_name: 'Rosa', last_name: 'Gil' })
  })

  it('makes one patient of a contact, who has not come to the clinic yet', async () => {
    const first = await convertLead(await read(), { firstName: 'Eva', lastName: 'Ruiz' })
    expect(first).toMatchObject({ alreadyLinked: false, patient: { email: 'eva@laralis.test', campaign_id: 'k1', first_visit_date: null, acquisition_date: '2026-05-05' } })
    expect(fakeConvex.rows('leads')[0]).toMatchObject({ status: 'converted' })
    const again = await convertLead(await read(), { firstName: 'Eva', lastName: 'Ruiz' })
    expect(again).toMatchObject({ alreadyLinked: true })
    expect(fakeConvex.rows('patients').filter((row) => row.clinic_id === 'clinic')).toHaveLength(1)
  })

  it('makes one patient when it is asked twice at once, and another one after that one is deleted', async () => {
    const id = '0b6f7a52-3c1d-4e8f-9a2b-5d4c3b2a1f00'
    const person = { firstName: 'Eva', lastName: 'Ruiz', allowSameName: true }
    const ours = () => fakeConvex.rows('patients').filter((row) => row.clinic_id === 'clinic').map((row) => row.id)
    fakeConvex.seed('inbox_conversations', [{ id, clinic_id: 'clinic', lead_id: 'l1', status: 'pending' }])
    const seen = await read(id)
    await Promise.all([convertLead(seen, person), convertLead(seen, person)])
    const [first, ...others] = ours()
    expect(others).toEqual([])
    expect(await read(id)).toMatchObject({ patient_id: first })

    await fakeConvexServer.deleteConvexDocumentByLegacyId('patients', String(first))
    expect(await convertLead(await read(id), person)).toMatchObject({ alreadyLinked: false })
    expect(ours()).toEqual([expect.not.stringMatching(String(first))])
  })

  it('can be tried again when the connection drops, and keeps what arrived meanwhile', async () => {
    const seen = await read()
    fakeConvex.failOnBatch(1)
    await expect(convertLead(seen, { firstName: 'Eva', lastName: 'Ruiz' })).rejects.toThrow('connection lost')
    expect(fakeConvex.rows('leads')[0]).toMatchObject({ status: 'new' })
    // Another message arrives after reading the conversation and the lead
    const list = vi.spyOn(fakeConvexServer, 'listConvexDocumentsByClinic').mockImplementationOnce(async () => {
      fakeConvex.seed('inbox_conversations', [{ ...seen, id: 'c1', unread_count: 3 }])
      fakeConvex.seed('leads', [{ ...fakeConvex.rows('leads')[0], last_contacted_at: 'now' }])
      return []
    })
    expect(await convertLead(seen, { firstName: 'Eva', lastName: 'Ruiz' })).toMatchObject({ alreadyLinked: false })
    list.mockRestore()
    expect(await read()).toMatchObject({ unread_count: 3, patient_id: expect.any(String) })
    expect(fakeConvex.rows('leads')[0]).toMatchObject({ last_contacted_at: 'now', status: 'converted' })
  })

  it('does not repeat a patient that already exists', async () => {
    fakeConvex.seed('patients', [{ id: 'p1', clinic_id: 'clinic', first_name: 'Eva', last_name: 'Ruiz', email: 'EVA@laralis.test' }])
    expect(await convertLead(await read(), { firstName: 'Otra' })).toMatchObject({ duplicate: { code: 'DUPLICATE_PATIENT_EMAIL' } })
    expect(await convertLead(await read(), { firstName: 'eva', lastName: 'RUIZ', email: 'x@laralis.test' })).toMatchObject({ duplicate: { code: 'DUPLICATE_PATIENT_NAME' } })
  })

  it('takes the conversation of whoever answers, and keeps why an answer did not go out', async () => {
    await storeReply({ conversation: await read(), userId: 'ana', content: 'Hola', result: { success: false, error: 'no keys' } })
    expect(await read()).toMatchObject({ status: 'in_progress', assigned_user_id: 'ana', last_message_preview: 'Hola' })
    expect((await listMessages('c1')).at(-1)).toMatchObject({ direction: 'outbound', metadata: { provider_error: 'no keys' } })
  })
})
