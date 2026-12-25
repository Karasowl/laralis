'use client'

/** Saved conversations: open, rename and delete them. */
import { useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { iconButton } from '../AssistantDialog'
import type { ChatSession } from './chat-api'
import { useSessionTitle } from './use-session-title'

interface ChatHistoryListProps {
  sessions: ChatSession[] | null
  failed: boolean
  currentSessionId: string | null
  onSelect: (sessionId: string) => void
  onNew: () => void
  onRename: (sessionId: string, title: string) => Promise<void>
  onDelete: (sessionId: string) => Promise<void>
  onReload: () => void
  onClose?: () => void
}

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function useTimeAgo() {
  const t = useTranslations('aiAssistant.query.history')
  return (date: string): string => {
    const seconds = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 1000))
    if (seconds < 10) return t('now')
    if (seconds < MINUTE) return t('justNow')
    if (seconds < HOUR) return t('minutesAgo', { minutes: Math.floor(seconds / MINUTE) })
    if (seconds < DAY) return t('hoursAgo', { hours: Math.floor(seconds / HOUR) })
    const days = Math.floor(seconds / DAY)
    if (days < 7) return t('daysAgo', { days })
    if (days < 30) return t('weeksAgo', { weeks: Math.floor(days / 7) })
    return t('monthsAgo', { months: Math.floor(days / 30) })
  }
}

function SessionRow({
  session,
  active,
  onSelect,
  onRename,
  onDelete,
}: { session: ChatSession; active: boolean } & Pick<ChatHistoryListProps, 'onSelect' | 'onRename' | 'onDelete'>) {
  const t = useTranslations('aiAssistant.query.history')
  const timeAgo = useTimeAgo()
  const title = useSessionTitle()(session.title)
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setFailed(false)
    try {
      await work()
      setMode('view')
    } catch (error) {
      console.error('[Lara] Could not change the conversation:', error)
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const rename = (event: FormEvent) => {
    event.preventDefault()
    const next = draft.trim()
    if (!next || next === title) return setMode('view')
    void run(() => onRename(session.id, next))
  }

  const cancel = () => {
    setMode('view')
    setFailed(false)
  }

  return (
    <li
      className={cn(
        'group rounded-lg border transition-colors',
        active ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/20' : 'border-transparent hover:bg-muted'
      )}
    >
      {mode === 'view' && (
        <div className="flex items-start">
          <button
            type="button"
            onClick={() => onSelect(session.id)}
            aria-current={active || undefined}
            className="min-w-0 flex-1 rounded-lg p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="line-clamp-2 break-words text-sm font-medium">{title}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{timeAgo(session.updated_at)}</span>
          </button>
          {/* With a mouse they appear on the row. Fingers and keyboards always have them */}
          <div
            className={cn(
              'flex shrink-0 py-2 pr-1 transition-opacity',
              !active &&
                '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100'
            )}
          >
            <button
              type="button"
              onClick={() => {
                setDraft(title)
                setMode('edit')
              }}
              className={cn(iconButton, 'text-muted-foreground [@media(hover:hover)]:h-8 [@media(hover:hover)]:w-8')}
              aria-label={`${t('editTitle')}: ${title}`}
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setMode('delete')}
              className={cn(iconButton, 'text-muted-foreground hover:text-red-600 [@media(hover:hover)]:h-8 [@media(hover:hover)]:w-8')}
              aria-label={`${t('deleteSession')}: ${title}`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {mode === 'edit' && (
        <form onSubmit={rename} className="flex items-center gap-1 p-2">
          <input
            type="text"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              // Only leaves the edition: the window stays open
              event.stopPropagation()
              cancel()
            }}
            maxLength={120}
            autoFocus
            disabled={busy}
            aria-label={t('editTitle')}
            className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3 text-base focus:outline-none focus:ring-2 focus:ring-primary sm:text-sm"
          />
          <button type="submit" disabled={busy} className={iconButton} aria-label={t('save')}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4 text-green-700 dark:text-green-400" />}
          </button>
          <button type="button" onClick={cancel} disabled={busy} className={iconButton} aria-label={t('cancel')}>
            <X className="h-4 w-4 text-red-600 dark:text-red-400" />
          </button>
        </form>
      )}

      {mode === 'delete' && (
        <div className="space-y-3 p-3" role="group" aria-label={t('confirmDelete')}>
          <p className="break-words text-sm font-medium">{t('confirmDelete')}</p>
          <p className="text-xs text-muted-foreground">
            {title}. {t('confirmDeleteDesc')}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => run(() => onDelete(session.id))}
              disabled={busy}
              className="h-11 flex-1 rounded-lg bg-red-600 px-3 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
            >
              {t('confirmDeleteButton')}
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={busy}
              autoFocus
              className="h-11 flex-1 rounded-lg bg-muted px-3 text-sm font-medium transition-colors hover:bg-muted/70 disabled:opacity-50"
            >
              {t('cancel')}
            </button>
          </div>
        </div>
      )}

      {failed && (
        <p role="alert" className="px-3 pb-3 text-xs text-red-700 dark:text-red-300">
          {t('changeError')}
        </p>
      )}
    </li>
  )
}

export function ChatHistoryList({
  sessions,
  failed,
  currentSessionId,
  onSelect,
  onNew,
  onRename,
  onDelete,
  onReload,
  onClose,
}: ChatHistoryListProps) {
  const t = useTranslations('aiAssistant.query.history')

  return (
    <section aria-label={t('title')} className="flex h-full flex-col bg-background">
      <div className="flex min-h-[4.25rem] items-center justify-between border-b px-4 py-2">
        <h3 className="text-lg font-semibold">{t('title')}</h3>
        {onClose && (
          <button type="button" onClick={onClose} className={cn(iconButton, 'hover:bg-muted')} aria-label={t('close')}>
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="p-4">
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-purple-600 to-pink-600 px-4 py-3 font-medium text-white shadow-lg transition-all hover:from-purple-700 hover:to-pink-700 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          <Plus className="h-5 w-5" />
          {t('newChat')}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
        {failed && !sessions && (
          <div role="alert" className="space-y-3 py-8 text-center text-sm">
            <p>{t('loadError')}</p>
            <button type="button" onClick={onReload} className="h-11 rounded-lg border px-4 font-medium hover:bg-muted">
              {t('retry')}
            </button>
          </div>
        )}
        {!failed && !sessions && (
          <div className="flex justify-center py-8" role="status" aria-label={t('loading')}>
            <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
          </div>
        )}
        {sessions?.length === 0 && (
          <div className="py-12 text-center text-muted-foreground">
            <p className="mb-2">{t('emptyHistory')}</p>
            <p className="text-sm">{t('emptyHistoryDesc')}</p>
          </div>
        )}
        {sessions && sessions.length > 0 && (
          <ul className="space-y-2">
            {sessions.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                active={session.id === currentSessionId}
                onSelect={onSelect}
                onRename={onRename}
                onDelete={onDelete}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
