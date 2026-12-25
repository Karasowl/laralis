'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { MessageCircle } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadProblem } from '@/components/settings/LoadProblem'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { InboxMessage } from './types'
import type { Loaded } from './use-inbox'

interface MessageListProps {
  messages: Loaded<InboxMessage[]>
  onRetry: () => void
}

export function MessageList({ messages, onRetry }: MessageListProps) {
  const t = useTranslations('inbox')
  const locale = useLocale()
  const list = useRef<HTMLDivElement>(null)
  const moment = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
    [locale]
  )
  const rows = messages && 'data' in messages ? messages.data : []
  const lastId = rows.at(-1)?.id

  // Only the list moves, never the page.
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [lastId])

  return (
    <div ref={list} role="log" aria-label={t('messages')} tabIndex={0} className="flex-1 space-y-3 overflow-y-auto p-4 focus-visible:outline-none">
      {!messages && (
        <>
          <Skeleton className="h-12 w-3/5 rounded-2xl" />
          <Skeleton className="ml-auto h-12 w-1/2 rounded-2xl" />
          <Skeleton className="h-12 w-2/5 rounded-2xl" />
        </>
      )}
      {messages && 'failure' in messages && (
        <LoadProblem status={messages.failure.status} message={t('errors.loadMessages')} onRetry={onRetry} />
      )}
      {messages && 'data' in messages && rows.length === 0 && (
        <EmptyState
          icon={<MessageCircle />}
          title={t('emptyConversation.noMessages')}
          description={t('emptyConversation.noMessagesDescription')}
        />
      )}
      {rows.map((message) => {
        const isOurs = message.direction === 'outbound'
        const failed = isOurs && Boolean(message.metadata?.provider_error)
        return (
          <div key={message.id} className={cn('flex', isOurs ? 'justify-end' : 'justify-start')}>
            <div
              className={cn(
                'max-w-[85%] rounded-2xl px-3 py-2 text-sm sm:max-w-[75%]',
                failed
                  ? 'border border-destructive/50 bg-destructive/10 text-foreground'
                  : isOurs
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-foreground'
              )}
            >
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.content}</p>
              <p
                className={cn(
                  'mt-1 text-xs',
                  failed ? 'font-medium text-destructive' : isOurs ? 'text-primary-foreground/80' : 'text-muted-foreground'
                )}
              >
                {failed && <span>{`${t('notSent')} · `}</span>}
                <span>{moment.format(new Date(message.created_at))}</span>
              </p>
            </div>
          </div>
        )
      })}
    </div>
  )
}
