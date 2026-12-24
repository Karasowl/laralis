'use client'

/**
 * State of the conversations with Lara: asking, stopping, retrying, saving and opening old chats.
 *
 * An answer belongs to the conversation where it was asked. If the person opens another one
 * meanwhile, it keeps going there, and it is waiting for them when they come back.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { readableReasoning } from '@/lib/ai/reasoning'
import type { ActionSuggestion } from '@/lib/ai/types'
import * as api from './chat-api'
import { ActionFailure, ChatError, type AnswerMode, type ChatProblem, type ChatSession, type MessageMetadata } from './chat-api'

/** A proposal that waits for a yes or a no */
export interface ChatCard {
  suggestion: ActionSuggestion
  saving: boolean
  /** Code of what went wrong, under aiAssistant.actions.errors */
  problem: string | null
  /** A try lost its answer, so nobody knows if it was saved */
  unsure: boolean
}

const waiting = (suggestion: ActionSuggestion): ChatCard => ({ suggestion, saving: false, problem: null, unsure: false })

export interface ChatMessage {
  /** Only for this screen */
  id: string
  role: 'user' | 'assistant'
  text: string
  thinking?: string
  responseTimeMs?: number
  card?: ChatCard
}

interface Conversation {
  messages: ChatMessage[]
  /** What was said before. A question asked while it arrives waits for it, and goes after it */
  loaded: Promise<unknown>
  sessionId: string | null
  /** The saved conversation. It is created with the first question, never before */
  session: Promise<string> | null
  /** Saves go one after the other, so the order is kept */
  saves: Promise<unknown>
  savedIds: Map<string, Promise<string | null>>
  answering: AbortController | null
  problem: ChatProblem | null
  saveFailed: boolean
}

const HISTORY_LENGTH = 10
const TITLE_LENGTH = 60

const newConversation = (sessionId: string | null = null): Conversation => ({
  messages: [],
  loaded: Promise.resolve(),
  sessionId,
  session: sessionId ? Promise.resolve(sessionId) : null,
  saves: Promise.resolve(),
  savedIds: new Map(),
  answering: null,
  problem: null,
  saveFailed: false,
})

const viewOf = ({ messages, sessionId, answering, problem, saveFailed }: Conversation) => ({
  messages,
  sessionId,
  busy: answering !== null,
  problem,
  saveFailed,
})

let lastId = 0
const newId = () => `message-${++lastId}`

const shorten = (text: string) =>
  text.length > TITLE_LENGTH ? `${text.slice(0, TITLE_LENGTH).trimEnd()}...` : text

const newestFirst = (sessions: ChatSession[]) => [...sessions].sort((a, b) => b.updated_at.localeCompare(a.updated_at))

/** onSaved: something of the clinic changed, or may have changed */
export function useLaraChat(clinicId: string, model: AnswerMode, onSaved: () => void) {
  const locale = useLocale()
  const t = useTranslations('aiAssistant')
  const current = useRef(newConversation())
  /** Conversations that still wait for an answer, a card or a save */
  const running = useRef(new Set<Conversation>())
  /** The person wrote their title, so it does not get an automatic one */
  const renamed = useRef(new Set<string>())
  const [view, setView] = useState(() => viewOf(current.current))
  const [sessions, setSessions] = useState<ChatSession[] | null>(null)
  const [sessionsFailed, setSessionsFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)

  const change = useCallback((chat: Conversation, values: Partial<Conversation>) => {
    Object.assign(chat, values)
    if (current.current === chat) setView(viewOf(chat))
  }, [])

  const enter = useCallback((chat: Conversation) => {
    current.current = chat
    setLoading(false)
    setLoadFailed(false)
    setView(viewOf(chat))
  }, [])

  /** Opens a conversation, or the latest one when none is given */
  const open = useCallback(
    async (id?: string) => {
      const alive = id && Array.from(running.current).find((chat) => chat.sessionId === id)
      if (alive) return enter(alive)

      const chat = newConversation(id)
      enter(chat)
      setLoading(true)
      const load = async () => {
        try {
          const { session, messages } = await api.loadConversation(id ? { sessionId: id } : { clinicId })
          const before = messages.map(({ id: savedId, role, content, metadata }) => {
            const message: ChatMessage = {
              id: newId(),
              role,
              text: content,
              thinking: readableReasoning(metadata?.thinking, locale),
              responseTimeMs: metadata?.responseTimeMs,
              // Cards from before they listed their changes cannot be confirmed safely
              card: metadata?.suggestedAction?.preview ? waiting(metadata.suggestedAction) : undefined,
            }
            chat.savedIds.set(message.id, Promise.resolve(savedId))
            return message
          })
          change(chat, {
            sessionId: session?.id ?? null,
            session: session ? Promise.resolve(session.id) : null,
            messages: [...before, ...chat.messages],
            problem: chat.messages.length === 0 && before[before.length - 1]?.role === 'user' ? 'unanswered' : chat.problem,
          })
        } catch (error) {
          console.error('[Lara] Could not open the conversation:', error)
          if (current.current === chat) setLoadFailed(true)
        } finally {
          if (current.current === chat) setLoading(false)
        }
      }
      chat.loaded = load()
      // Its first save needs to know which conversation it is
      chat.saves = chat.loaded
      await chat.loaded
    },
    [change, clinicId, enter, locale]
  )

  const loadSessions = useCallback(async () => {
    setSessionsFailed(false)
    try {
      setSessions(newestFirst(await api.listSessions(clinicId)))
    } catch (error) {
      console.error('[Lara] Could not load the history:', error)
      setSessionsFailed(true)
    }
  }, [clinicId])

  useEffect(() => {
    void open()
    void loadSessions()
  }, [open, loadSessions])

  const sessionOf = useCallback(
    (chat: Conversation, firstQuestion: string) => {
      chat.session ??= api.createSession(clinicId, shorten(firstQuestion)).then((session) => {
        change(chat, { sessionId: session.id })
        setSessions((list) => [session, ...(list ?? [])])
        return session.id
      })
      return chat.session
    },
    [change, clinicId]
  )

  const save = useCallback(
    (chat: Conversation, message: ChatMessage, metadata?: MessageMetadata) => {
      const saved = chat.saves.then(async () => {
        try {
          const id = await sessionOf(chat, message.text)
          const savedId = await api.addMessage(id, message.role, message.text, metadata)
          const now = new Date().toISOString()
          setSessions(
            (list) => list && newestFirst(list.map((item) => (item.id === id ? { ...item, updated_at: now } : item)))
          )
          return savedId
        } catch (error) {
          console.error('[Lara] Could not save the message:', error)
          // Without a conversation, the next message tries to create it again
          if (!chat.sessionId) chat.session = null
          change(chat, { saveFailed: true })
          return null
        }
      })
      chat.savedIds.set(message.id, saved)
      chat.saves = saved
      return saved
    },
    [change, sessionOf]
  )

  /** Nothing is left to wait for: the next time it opens, it comes from the server */
  const settle = useCallback(async (chat: Conversation) => {
    await chat.saves
    // Only this screen knows that the answer of a save was lost
    if (!chat.answering && !chat.messages.some(({ card }) => card?.saving || card?.unsure)) running.current.delete(chat)
  }, [])

  /** The first question stays as the title until this one arrives */
  const nameAfter = useCallback(async (chat: Conversation, exchange: string) => {
    await chat.saves
    if (!chat.sessionId || renamed.current.has(chat.sessionId)) return
    try {
      const named = await api.nameSession(chat.sessionId, exchange)
      setSessions((list) => list && list.map((item) => (item.id === named.id ? { ...item, title: named.title } : item)))
    } catch (error) {
      console.error('[Lara] Could not name the conversation:', error)
    }
  }, [])

  const answer = useCallback(
    async (chat: Conversation, message: ChatMessage) => {
      const question = message.text
      const controller = new AbortController()
      const reply: ChatMessage = { id: newId(), role: 'assistant', text: '' }
      const write = (values: Partial<ChatMessage>) => ({
        messages: [...chat.messages.filter((message) => message.id !== reply.id), { ...reply, ...values }],
      })
      const startedAt = Date.now()
      running.current.add(chat)
      change(chat, { answering: controller, problem: null })
      try {
        await Promise.race([
          chat.loaded,
          new Promise((_resolve, reject) =>
            controller.signal.addEventListener('abort', () => reject(new ChatError('stopped')))
          ),
        ])
        const previous = chat.messages.slice(0, chat.messages.findIndex(({ id }) => id === message.id))
        const conversationHistory = previous.slice(-HISTORY_LENGTH).map(({ role, text }) => ({ role, content: text }))
        const { text, metadata } = await api.askLara(
          { query: question, clinicId, locale, model, conversationHistory },
          controller.signal,
          (soFar) => change(chat, write({ text: soFar }))
        )
        const { thinking, suggestedAction } = metadata
        const responseTimeMs = Date.now() - startedAt
        // Lara may propose a change without a word
        const card = suggestedAction && waiting(suggestedAction)
        const complete = { text: text.trim() ? text : t('query.actionReady'), thinking, responseTimeMs, card }
        change(chat, { ...write(complete), answering: null })
        void save(chat, { ...reply, ...complete }, { thinking, suggestedAction, responseTimeMs })
        if (previous.length === 0) void nameAfter(chat, `${question.slice(0, 500)}\n${text.slice(0, 200)}`)
      } catch (error) {
        const problem = error instanceof ChatError ? error.problem : 'unavailable'
        if (problem !== 'stopped') console.error('[Lara] No answer:', error)
        change(chat, { answering: null, problem })
      }
      await settle(chat)
    },
    [change, clinicId, locale, model, nameAfter, save, settle, t]
  )

  const ask = useCallback(
    (question: string): boolean => {
      const chat = current.current
      const text = question.trim()
      if (!text || chat.answering) return false
      const message: ChatMessage = { id: newId(), role: 'user', text }
      change(chat, { messages: [...chat.messages, message] })
      void save(chat, message)
      void answer(chat, message)
      return true
    },
    [answer, change, save]
  )

  /** Asks the last question again, without repeating it on the screen or in the history */
  const retry = useCallback(() => {
    const chat = current.current
    const index = chat.messages.map((message) => message.role).lastIndexOf('user')
    if (index < 0 || chat.answering) return
    // Whatever arrived before the connection dropped is replaced
    change(chat, { messages: chat.messages.slice(0, index + 1) })
    void answer(chat, chat.messages[index])
  }, [answer, change])

  const stop = useCallback(() => current.current.answering?.abort(), [])

  const startNew = useCallback(() => enter(newConversation()), [enter])

  /** The card goes away for good and the note stays in its place, in the conversation where it was */
  const closeCard = useCallback(
    (chat: Conversation, messageId: string, note: string) => {
      const message: ChatMessage = { id: newId(), role: 'assistant', text: note }
      change(chat, {
        messages: [...chat.messages.map((item) => (item.id === messageId ? { ...item, card: undefined } : item)), message],
      })
      chat.saves = chat.saves.then(async () => {
        const savedId = await chat.savedIds.get(messageId)
        if (!chat.sessionId || !savedId) return
        await api
          .closeSuggestion(chat.sessionId, savedId)
          .catch((error) => console.error('[Lara] Could not close the card:', error))
      })
      void save(chat, message)
    },
    [change, save]
  )

  const confirmCard = useCallback(
    async (messageId: string) => {
      const chat = current.current
      const card = chat.messages.find(({ id }) => id === messageId)?.card
      if (!card || card.saving) return
      const update = (values: Partial<ChatCard>) =>
        change(chat, {
          messages: chat.messages.map((item) => (item.id === messageId && item.card ? { ...item, card: { ...item.card, ...values } } : item)),
        })
      running.current.add(chat)
      update({ saving: true, problem: null })
      try {
        closeCard(chat, messageId, await api.confirmAction(card.suggestion, clinicId))
        onSaved()
      } catch (error) {
        console.error('[Lara] The action failed:', error)
        const { code, unsure } = error instanceof ActionFailure ? error : new ActionFailure('OFFLINE', true)
        // After a lost answer the data may have changed because of the first try, which did save it
        const problem = card.unsure && code === 'DATA_CHANGED' ? 'PARTIALLY_SAVED' : code
        update({ saving: false, problem, unsure: card.unsure || unsure })
        if (unsure) onSaved()
      }
      await settle(chat)
    },
    [change, clinicId, closeCard, onSaved, settle]
  )

  const rejectCard = useCallback(
    (messageId: string) => {
      const chat = current.current
      const card = chat.messages.find(({ id }) => id === messageId)?.card
      if (!card || card.saving) return
      closeCard(chat, messageId, t(card.unsure ? 'results.unsure' : 'results.cancelled'))
      void settle(chat)
    },
    [closeCard, settle, t]
  )

  const rename = useCallback(async (id: string, title: string) => {
    renamed.current.add(id)
    await api.renameSession(id, title)
    setSessions((list) => list && list.map((session) => (session.id === id ? { ...session, title } : session)))
  }, [])

  const remove = useCallback(
    async (id: string) => {
      const alive = [current.current, ...Array.from(running.current)].filter((chat) => chat.sessionId === id)
      alive.forEach((chat) => chat.answering?.abort())
      // A message saved after the conversation is gone would stay there forever
      await Promise.all(alive.map((chat) => chat.saves))
      await api.deleteSession(id)
      setSessions((list) => list && list.filter((session) => session.id !== id))
      if (current.current.sessionId === id) startNew()
    },
    [startNew]
  )

  return {
    ...view,
    title: sessions?.find((session) => session.id === view.sessionId)?.title ?? null,
    sessions,
    sessionsFailed,
    loading,
    loadFailed,
    ask,
    retry,
    stop,
    open,
    startNew,
    confirmCard,
    rejectCard,
    loadSessions,
    rename,
    remove,
  }
}

export type LaraChat = ReturnType<typeof useLaraChat>
