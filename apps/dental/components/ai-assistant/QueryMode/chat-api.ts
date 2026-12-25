/** Calls of the chat: asking Lara, and keeping the conversations */
import type { ActionSuggestion } from '@/lib/ai/types'
import { readEvents } from './sse'

export interface ChatSession {
  id: string
  title: string
  created_at: string
  updated_at: string
}

export interface MessageMetadata {
  thinking?: string
  suggestedAction?: ActionSuggestion
  responseTimeMs?: number
}

export interface SavedMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  metadata?: MessageMetadata
}

export type ChatProblem =
  | 'offline'
  | 'cut'
  | 'stopped'
  | 'overloaded'
  | 'blocked'
  | 'forbidden'
  | 'signedOut'
  /** The page was closed before the answer arrived */
  | 'unanswered'
  | 'unavailable'

export class ChatError extends Error {
  constructor(public problem: ChatProblem) {
    super(problem)
    this.name = 'ChatError'
  }
}

const HISTORY = '/api/ai/chat/history'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  if (!response.ok) throw new Error(`${init?.method ?? 'GET'} ${HISTORY}: ${response.status}`)
  return response.json()
}

const send = <T>(method: string, body: Record<string, unknown>) =>
  request<T>(HISTORY, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const listSessions = (clinicId: string) =>
  request<{ sessions: ChatSession[] }>(`${HISTORY}?mode=list&clinicId=${clinicId}`).then((data) => data.sessions)

/** One conversation, or the latest of the clinic */
export const loadConversation = (from: { sessionId: string } | { clinicId: string }) =>
  request<{ session: ChatSession | null; messages: SavedMessage[] }>(`${HISTORY}?${new URLSearchParams(from)}`)

export const createSession = (clinicId: string, title: string) =>
  send<{ session: ChatSession }>('POST', { action: 'create_session', clinicId, title }).then((data) => data.session)

export const addMessage = (sessionId: string, role: 'user' | 'assistant', message: string, metadata: MessageMetadata = {}) =>
  send<{ message: { id: string } }>('POST', { action: 'add_message', sessionId, role, message, metadata }).then(
    (data) => data.message.id
  )

/** The card was confirmed or rejected, so it must not come back when the chat is opened again */
export const closeSuggestion = (sessionId: string, messageId: string) =>
  send('POST', { action: 'close_suggestion', sessionId, messageId })

export const nameSession = (sessionId: string, message: string) =>
  send<{ session: ChatSession }>('POST', { action: 'generate_title', sessionId, message }).then((data) => data.session)

export const renameSession = (sessionId: string, title: string) => send('PATCH', { sessionId, title })

export const deleteSession = (sessionId: string) => request(`${HISTORY}?sessionId=${sessionId}`, { method: 'DELETE' })

/** Why a card was not carried out. unsure: it may be saved, and only the answer got lost */
export class ActionFailure extends Error {
  constructor(
    public code: string,
    public unsure: boolean
  ) {
    super(code)
    this.name = 'ActionFailure'
  }
}

/** Does what the card says. Returns the text that tells what was done */
export async function confirmAction(suggestion: ActionSuggestion, clinicId: string): Promise<string> {
  let response: Response
  let body: { success?: boolean; data?: { result: { message: string } }; error?: { code?: string } }
  try {
    response = await fetch(`/api/actions/${suggestion.action.replace(/_/g, '-')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...suggestion.params,
        clinic_id: clinicId,
        suggestion_id: suggestion.id,
        shown: suggestion.preview.changes,
      }),
    })
    if (response.status === 401) throw new ActionFailure('SIGNED_OUT', false)
    if (response.status === 403) throw new ActionFailure('FORBIDDEN', false)
    body = await response.json()
  } catch (error) {
    throw error instanceof ActionFailure ? error : new ActionFailure('OFFLINE', true)
  }
  if (response.ok && body.success && body.data) return body.data.result.message
  const code = body.error?.code
  // Only the server knows that nothing was saved. Any other answer leaves the doubt
  throw code ? new ActionFailure(code, code === 'PARTIALLY_SAVED') : new ActionFailure('OFFLINE', true)
}

function problemOf(response: Response): ChatProblem {
  if (response.status === 429) return 'overloaded'
  if (response.status === 401) return 'signedOut'
  if (response.status === 403) return 'forbidden'
  return 'unavailable'
}

const STREAM_PROBLEMS: Record<string, ChatProblem> = { content_blocked: 'blocked', overloaded: 'overloaded' }

export type AnswerMode = 'kimi-k2-thinking' | 'moonshot-v1-32k'

export interface Question {
  query: string
  clinicId: string
  locale: string
  model: AnswerMode
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>
}

/** Asks Lara. onText gets the answer so far every time a new part arrives */
export async function askLara(
  question: Question,
  signal: AbortSignal,
  onText: (text: string) => void
): Promise<{ text: string; metadata: MessageMetadata }> {
  let text = ''
  try {
    const response = await fetch('/api/ai/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(question),
      signal,
    })
    if (!response.ok || !response.body) throw new ChatError(problemOf(response))

    let metadata: MessageMetadata = {}
    for await (const event of readEvents(response.body)) {
      if (event === '[DONE]') return { text, metadata }
      const { type, data } = JSON.parse(event)
      if (type === 'content') onText((text += data))
      else if (type === 'metadata') metadata = data
      else if (type === 'error') throw new ChatError(STREAM_PROBLEMS[data.code] ?? 'unavailable')
    }
    // The answer always closes with [DONE]: without it, something is missing
    throw new ChatError('cut')
  } catch (error) {
    if (signal.aborted) throw new ChatError('stopped')
    if (error instanceof ChatError) throw error
    throw new ChatError(text ? 'cut' : 'offline')
  }
}
