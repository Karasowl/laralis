'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { InboxConversation, InboxMessage } from './types'

const REFRESH_MS = 15_000

export type Loaded<T> = { data: T } | { failure: { status?: number } } | null

async function read<T>(url: string): Promise<Loaded<T>> {
  const response = await fetch(url, { cache: 'no-store' }).catch(() => null)
  if (!response?.ok) return { failure: { status: response?.status } }
  return { data: (await response.json()).data }
}

/** Sends a change of the inbox. Returns the answer and the code of the error, if any. */
export async function sendToInbox(path: string, body: object) {
  const response = await fetch(`/api/inbox/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null)
  const answer = (await response?.json().catch(() => null)) ?? {}
  return { ok: Boolean(response?.ok), status: response?.status, code: answer.code ?? answer.error, data: answer.data }
}

/**
 * The conversations of the clinic, asked again every few seconds while someone is looking.
 * The messages of the open one are only read again when that list says that there is something new.
 */
export function useInbox(clinicId: string | undefined, openId: string | null) {
  const [conversations, setConversations] = useState<Loaded<InboxConversation[]>>(null)
  const [thread, setThread] = useState<{ id: string; messages: Loaded<InboxMessage[]> } | null>(null)
  const shown = useRef({ clinicId, openId })
  shown.current = { clinicId, openId }

  const refresh = useCallback(async () => {
    if (!clinicId) return
    const next = await read<InboxConversation[]>('/api/inbox/conversations')
    if (shown.current.clinicId !== clinicId) return
    // A connection that fails for a moment does not empty the screen.
    setConversations((previous) => ('data' in (next ?? {}) || !previous || !('data' in previous) ? next : previous))
  }, [clinicId])

  useEffect(() => {
    setConversations(null)
    void refresh()
    const whenVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const timer = window.setInterval(whenVisible, REFRESH_MS)
    document.addEventListener('visibilitychange', whenVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', whenVisible)
    }
  }, [refresh])

  const loadMessages = useCallback(async () => {
    if (!openId) return
    const messages = await read<InboxMessage[]>(`/api/inbox/messages?conversationId=${openId}`)
    // A slow answer must not appear under the conversation opened after it.
    if (shown.current.openId === openId) setThread({ id: openId, messages })
  }, [openId])

  const open = conversations && 'data' in conversations ? conversations.data.find((row) => row.id === openId) : undefined
  const lastMessageAt = open?.last_message_at
  useEffect(() => {
    void loadMessages()
  }, [loadMessages, lastMessageAt])

  const change = useCallback((id: string, changes: Partial<InboxConversation>) => {
    setConversations((previous) =>
      previous && 'data' in previous
        ? { data: previous.data.map((row) => (row.id === id ? { ...row, ...changes } : row)) }
        : previous
    )
  }, [])

  return {
    conversations,
    messages: thread?.id === openId ? thread?.messages ?? null : null,
    refresh,
    loadMessages,
    /** Shows a change at once, without waiting for the list. */
    change,
  }
}
