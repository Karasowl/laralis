'use client'

/** The conversation. It follows the new messages unless the person is reading further up */
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertCircle, ArrowDown, Loader2, RotateCcw } from 'lucide-react'
import type { LaraClinic } from '../types'
import { ChatMessage } from './ChatMessage'
import type { LaraChat } from './use-lara-chat'

interface ChatMessagesProps {
  chat: LaraChat
  clinic: LaraClinic
  examples: string[]
  /** Name of the way of answering that is on */
  mode: string
  onConfirm: (messageId: string) => void
  onReject: (messageId: string) => void
}

/** Closer than this to the end counts as being at the end */
const NEAR_END = 100

const GREETING_ID = 'greeting'

/** Keeps the start of a new answer in sight: long ones are read from the top */
function useFollowMessages({ messages, busy, sessionId }: LaraChat) {
  const container = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const [away, setAway] = useState(false)

  const toEnd = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const box = container.current
    if (!box) return
    following.current = true
    box.scrollTo({ top: box.scrollHeight, behavior })
  }, [])

  const onScroll = useCallback(() => {
    const box = container.current
    if (!box) return
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_END
    if (atEnd) following.current = true
    setAway(!atEnd)
  }, [])

  // The person scrolls up to read: new messages must not pull them down
  const onUserScroll = useCallback(() => {
    following.current = false
  }, [])

  const count = messages.length
  const lastRole = messages[count - 1]?.role
  const card = messages[count - 1]?.card
  const shown = useRef(sessionId)
  useLayoutEffect(() => {
    const box = container.current
    // Another conversation starts from scratch. The one on the screen only got its id
    const another = shown.current !== null && shown.current !== sessionId
    shown.current = sessionId
    // Asking brings the person back to the end, wherever they were reading
    if (another || count === 0 || (busy && lastRole === 'user')) following.current = true
    if (!box || !following.current) return
    if (count === 0) {
      box.scrollTo({ top: 0, behavior: 'auto' })
      return
    }
    const bubbles = box.querySelectorAll<HTMLElement>('[data-lara-message-role]')
    const last = bubbles[bubbles.length - 1]
    // A card waits for an answer, so its buttons have to be in sight, also under a problem
    if (busy || lastRole !== 'assistant' || !last || card) return toEnd('auto')
    // The question stays above its answer when both fit
    const question = bubbles[bubbles.length - 2]
    const target = question && last.offsetHeight + question.offsetHeight < box.clientHeight ? question : last
    box.scrollTo({ top: target.offsetTop - box.offsetTop - 16, behavior: 'auto' })
    onScroll()
  }, [busy, card, count, lastRole, onScroll, sessionId, toEnd])

  return { container, away, onScroll, onUserScroll, toEnd }
}

export function ChatMessages({ chat, clinic, examples, mode, onConfirm, onReject }: ChatMessagesProps) {
  const t = useTranslations('aiAssistant')
  const { container, away, onScroll, onUserScroll, toEnd } = useFollowMessages(chat)
  const { messages, busy, loading, loadFailed, problem, saveFailed } = chat
  const isNew = messages.length === 0 && !loading && !loadFailed

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={container}
        onScroll={onScroll}
        onWheel={onUserScroll}
        onTouchMove={onUserScroll}
        onKeyDown={onUserScroll}
        role="log"
        aria-label={t('query.conversation')}
        aria-busy={busy}
        tabIndex={0}
        className="h-full space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 sm:p-6 group-data-[compact=true]/lara:py-2"
        data-testid="lara-query-scroll"
      >
        {loading && (
          <div className="flex justify-center py-8" role="status" aria-label={t('query.loadingConversation')}>
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        )}

        {loadFailed && (
          <Notice text={t('query.loadError')} action={t('query.retry')} onAction={() => chat.open(chat.sessionId ?? undefined)} />
        )}

        {isNew && (
          <>
            {examples.length > 0 && (
              <div className="mb-6 space-y-3">
                <p className="text-sm font-medium text-muted-foreground">{t('query.examples')}</p>
                <div className="grid gap-2">
                  {examples.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => chat.ask(example)}
                      className="min-h-11 rounded-lg border p-3 text-left text-sm transition-all hover:border-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:bg-primary/20"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <ChatMessage
              message={{ id: GREETING_ID, role: 'assistant', text: t('messages.greeting') }}
              index={0}
              clinic={clinic}
              onConfirm={onConfirm}
              onReject={onReject}
            />
          </>
        )}

        {messages.map((message, index) => (
          <ChatMessage key={message.id} message={message} index={index} clinic={clinic} onConfirm={onConfirm} onReject={onReject} />
        ))}

        {busy && (
          <div role="status" className="flex w-fit items-center gap-2 rounded-2xl border bg-muted/50 px-4 py-3 animate-in fade-in-0">
            <span aria-hidden className="flex gap-1">
              {['-0.3s', '-0.15s', '0s'].map((delay) => (
                <span key={delay} className="h-2 w-2 animate-bounce rounded-full bg-primary" style={{ animationDelay: delay }} />
              ))}
            </span>
            <span className="text-sm text-muted-foreground">{t('query.analyzing')}</span>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary dark:bg-primary/20">{mode}</span>
          </div>
        )}

        {problem && (
          <Notice
            text={t(`query.problems.${problem}`)}
            quiet={problem === 'stopped' || problem === 'unanswered'}
            // The same question would be refused again
            action={problem === 'blocked' || problem === 'forbidden' ? undefined : t('query.retry')}
            onAction={chat.retry}
          />
        )}
        {saveFailed && <Notice text={t('query.saveError')} quiet />}
      </div>

      {away && (
        <button
          type="button"
          onClick={() => toEnd()}
          className="absolute bottom-3 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-all animate-in fade-in zoom-in duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          aria-label={t('query.scrollToEnd')}
        >
          <ArrowDown className="h-5 w-5" />
        </button>
      )}
    </div>
  )
}

interface NoticeProps {
  text: string
  /** Not an error */
  quiet?: boolean
  action?: string
  onAction?: () => void
}

export function Notice({ text, quiet, action, onAction }: NoticeProps) {
  return (
    <div
      role={quiet ? 'status' : 'alert'}
      className={
        quiet
          ? 'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-muted/50 p-3 text-sm'
          : 'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300'
      }
    >
      <AlertCircle className="h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1 break-words">{text}</p>
      {action && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex h-11 items-center gap-2 rounded-lg border border-current px-4 font-medium transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          data-testid="lara-query-retry"
        >
          <RotateCcw className="h-4 w-4" />
          {action}
        </button>
      )}
    </div>
  )
}
