import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const tables: Record<string, Row[]> = {}
const readTable = vi.fn(async (table: string) => tables[table])

vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true, shouldUseConvexOnlyWritePath: () => true }))
vi.mock('@/lib/convex/server', () => ({
  getConvexDocumentByLegacyId: async (table: string, id: string) => tables[table].find((row) => row.id === id) ?? null,
  listConvexTable: (table: string) => readTable(table),
  listConvexDocumentsByClinic: async (table: string, clinicId: string) => tables[table].filter((row) => row.clinic_id === clinicId),
  upsertConvexDocumentByLegacyId: async (table: string, _id: string, row: Row) => void tables[table].push({ ...row }),
  patchConvexDocumentByLegacyId: async (table: string, id: string, values: Row) => void Object.assign(tables[table].find((row) => row.id === id)!, values),
  deleteConvexDocumentByLegacyId: async (table: string, id: string) => void (tables[table] = tables[table].filter((row) => row.id !== id)),
}))

import * as chats from './chat-store'

const say = (session: chats.StoredSession, content: string) => chats.addMessage(session, { role: 'user', content, metadata: {} })

beforeEach(() => {
  readTable.mockClear()
  tables.ai_chat_sessions = [{ id: 'before', user_id: 'ana', clinic_id: 'c1', title: 'De antes', created_at: '2026-01-01' }]
  tables.ai_chat_messages = [{ id: 'm0', session_id: 'before', role: 'user', content: 'Hola', created_at: '2026-01-01' }]
})

describe('messages of a conversation', () => {
  it('reads only those of the clinic, without going through every message ever written', async () => {
    const session = await chats.createSession('ana', 'c1', 'Nueva')
    await say(session, 'uno')
    await say(await chats.createSession('beto', 'c2', 'Otra'), 'de otra clínica')
    expect((await chats.listMessages(session)).map((message) => message.content)).toEqual(['uno'])
    expect(readTable).not.toHaveBeenCalled()
  })

  it('still opens and continues the conversations saved before', async () => {
    const session = (await chats.findSession('ana', 'before'))!
    await say(session, 'Sigo')
    expect((await chats.listMessages(session)).map((message) => message.content)).toEqual(['Hola', 'Sigo'])
  })

  it('deletes the conversation with its messages and nothing else', async () => {
    const session = await chats.createSession('ana', 'c1', 'Nueva')
    await say(session, 'uno')
    await chats.deleteSession(session)
    expect(tables.ai_chat_messages.map((row) => row.id)).toEqual(['m0'])
    expect(tables.ai_chat_sessions.map((row) => row.id)).toEqual(['before'])
  })
})

describe('automatic title', () => {
  it('never replaces the one the person wrote meanwhile', async () => {
    const session = await chats.createSession('ana', 'c1', '¿Cómo va el mes?')
    await chats.renameSession(session.id, 'Diciembre')
    expect((await chats.nameSession(session, 'Resumen del mes')).title).toBe('Diciembre')
    const other = await chats.createSession('ana', 'c1', 'Hola')
    expect((await chats.nameSession(other, 'Saludo')).title).toBe('Saludo')
  })
})
