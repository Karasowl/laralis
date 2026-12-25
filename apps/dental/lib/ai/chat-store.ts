/**
 * Lara's saved conversations. Each one belongs to one person and one clinic.
 *
 * SECURITY: Convex has no row level security, so every read of a conversation goes through
 * `find`, which only returns the ones of the person who asks.
 */
import {
  deleteConvexDocumentByLegacyId,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath } from '@/lib/data-backend'
import { createClient } from '@/lib/supabase/server'

const SESSIONS = 'ai_chat_sessions'
const MESSAGES = 'ai_chat_messages'
const ROW_CAP = 10_000

export interface StoredSession {
  id: string
  user_id: string
  clinic_id: string
  title: string
  created_at: string
  updated_at: string
  /** Its messages have the clinic, so they are read by index. The older ones need the whole table */
  messages_have_clinic: boolean
}

export interface StoredMessage {
  id: string
  session_id: string
  role: 'user' | 'assistant'
  content: string
  metadata: Record<string, unknown>
  created_at: string
}

type Row = Record<string, any>

const readsConvex = () => shouldReturnConvexData(SESSIONS)
const writesConvex = () => shouldUseConvexOnlyWritePath(SESSIONS)

const toSession = (row: Row): StoredSession => ({
  id: String(row.id ?? row.legacyId),
  user_id: String(row.user_id ?? ''),
  clinic_id: String(row.clinic_id ?? ''),
  title: String(row.title ?? ''),
  created_at: String(row.created_at ?? ''),
  updated_at: String(row.updated_at ?? row.created_at ?? ''),
  messages_have_clinic: row.messages_have_clinic === true,
})

/** Older answers were saved with a copy of the clinic's numbers. It never goes back to the browser */
const toMessage = (row: Row): StoredMessage => {
  const { data: _snapshot, ...metadata } = row.metadata ?? {}
  return {
    id: String(row.id ?? row.legacyId),
    session_id: String(row.session_id ?? ''),
    role: row.role === 'user' ? 'user' : 'assistant',
    content: String(row.content ?? ''),
    metadata,
    created_at: String(row.created_at ?? ''),
  }
}

function assertSaved(error: { message: string } | null) {
  if (error) throw new Error(`Could not save the conversation: ${error.message}`)
}

/** Newest first */
export async function listSessions(userId: string, clinicId: string): Promise<StoredSession[]> {
  let rows: Row[]
  if (readsConvex()) {
    rows = ((await listConvexDocumentsByClinic(SESSIONS, clinicId, ROW_CAP)) as Row[]).filter(
      (row) => row.user_id === userId
    )
  } else {
    const { data, error } = await createClient().from(SESSIONS).select('*').eq('user_id', userId).eq('clinic_id', clinicId)
    if (error) throw new Error(`Could not read the conversations: ${error.message}`)
    rows = data ?? []
  }
  return rows.map(toSession).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

/** The conversation, or null when it does not exist or belongs to someone else */
export async function findSession(userId: string, sessionId: string): Promise<StoredSession | null> {
  let row: Row | null
  if (readsConvex()) {
    row = (await getConvexDocumentByLegacyId(SESSIONS, sessionId)) as Row | null
  } else {
    row = (await createClient().from(SESSIONS).select('*').eq('id', sessionId).maybeSingle()).data
  }
  return row && row.user_id === userId ? toSession(row) : null
}

/** Oldest first */
export async function listMessages({ id, clinic_id, messages_have_clinic }: StoredSession): Promise<StoredMessage[]> {
  let rows: Row[]
  if (readsConvex()) {
    const all = messages_have_clinic ? listConvexDocumentsByClinic(MESSAGES, clinic_id, ROW_CAP) : listConvexTable(MESSAGES, ROW_CAP)
    rows = ((await all) as Row[]).filter((row) => row.session_id === id)
  } else {
    const { data, error } = await createClient().from(MESSAGES).select('*').eq('session_id', id)
    if (error) throw new Error(`Could not read the messages: ${error.message}`)
    rows = data ?? []
  }
  return rows.map(toMessage).sort((a, b) => a.created_at.localeCompare(b.created_at))
}

async function insert(table: string, row: Row) {
  if (writesConvex()) await upsertConvexDocumentByLegacyId(table, row.id, row)
  else assertSaved((await createClient().from(table).insert(row)).error)
}

async function patch(table: string, id: string, values: Row) {
  if (writesConvex()) await patchConvexDocumentByLegacyId(table, id, values)
  else assertSaved((await createClient().from(table).update(values).eq('id', id)).error)
}

export async function createSession(userId: string, clinicId: string, title: string): Promise<StoredSession> {
  const now = new Date().toISOString()
  const session = { id: crypto.randomUUID(), user_id: userId, clinic_id: clinicId, title, created_at: now, updated_at: now }
  await insert(SESSIONS, writesConvex() ? { ...session, messages_have_clinic: true } : session)
  return { ...session, messages_have_clinic: writesConvex() }
}

export async function addMessage(
  { id: sessionId, clinic_id }: StoredSession,
  { role, content, metadata }: Pick<StoredMessage, 'role' | 'content' | 'metadata'>
): Promise<StoredMessage> {
  const now = new Date().toISOString()
  const message = { id: crypto.randomUUID(), session_id: sessionId, role, content, metadata, created_at: now }
  await insert(MESSAGES, writesConvex() ? { ...message, clinic_id } : message)
  await patch(SESSIONS, sessionId, { updated_at: now })
  return message
}

export const renameSession = (sessionId: string, title: string) => patch(SESSIONS, sessionId, { title })

/** Automatic title. The one the person wrote while it was being thought stays */
export async function nameSession(session: StoredSession, title: string): Promise<StoredSession> {
  const now = await findSession(session.user_id, session.id)
  if (!now || now.title !== session.title) return now ?? session
  await renameSession(session.id, title)
  return { ...now, title }
}

/** Takes the card off a message, so an answered suggestion does not come back */
export async function closeSuggestion(session: StoredSession, messageId: string): Promise<boolean> {
  const message = (await listMessages(session)).find((item) => item.id === messageId)
  if (!message) return false
  const { suggestedAction: _answered, ...metadata } = message.metadata
  await patch(MESSAGES, messageId, { metadata })
  return true
}

/** Convex has no cascade: the messages go first, so nothing is left behind without its conversation */
export async function deleteSession(session: StoredSession): Promise<void> {
  if (!writesConvex()) {
    assertSaved((await createClient().from(SESSIONS).delete().eq('id', session.id)).error)
    return
  }
  const messages = await listMessages(session)
  await Promise.all(messages.map((message) => deleteConvexDocumentByLegacyId(MESSAGES, message.id)))
  await deleteConvexDocumentByLegacyId(SESSIONS, session.id)
}
