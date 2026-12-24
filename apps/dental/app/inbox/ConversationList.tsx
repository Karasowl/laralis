'use client'

import { useMemo } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { MessageCircle, Search } from 'lucide-react'
import { LoadProblem } from '@/components/settings/LoadProblem'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { StatusBadge } from './StatusBadge'
import { conversationName, searchConversations, type InboxConversation } from './types'
import type { Loaded } from './use-inbox'

interface ConversationListProps {
  conversations: Loaded<InboxConversation[]>
  openId: string | null
  onOpen: (conversation: InboxConversation) => void
  onRetry: () => void
  search: string
  onSearch: (search: string) => void
  className?: string
}

export function ConversationList({ conversations, openId, onOpen, onRetry, search, onSearch, className }: ConversationListProps) {
  const t = useTranslations('inbox')
  const locale = useLocale()
  const formatMoment = useMemo(() => {
    const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })
    const day = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' })
    return (value: string | null) => {
      if (!value) return ''
      const date = new Date(value)
      return (date.toDateString() === new Date().toDateString() ? time : day).format(date)
    }
  }, [locale])

  if (conversations && 'failure' in conversations) {
    return (
      <div className={className}>
        <LoadProblem status={conversations.failure.status} message={t('errors.loadConversations')} onRetry={onRetry} />
      </div>
    )
  }

  const all = conversations?.data ?? []
  const found = searchConversations(all, search)
  return (
    <Card className={cn('flex flex-col overflow-hidden', className)}>
      <div className="relative border-b p-4">
        <Search className="absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder={t('search.placeholder')}
          aria-label={t('search.placeholder')}
          className="pl-9"
        />
      </div>
      <div className="flex-1 lg:overflow-y-auto">
        {!conversations && (
          <div className="space-y-3 p-4">
            {[1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-16" />
            ))}
          </div>
        )}
        {conversations && found.length === 0 && (
          <EmptyState
            icon={<MessageCircle />}
            title={t(all.length > 0 ? 'search.nothing' : 'empty.title')}
            description={t(all.length > 0 ? 'search.nothingHint' : 'empty.description')}
          />
        )}
        <ul className="divide-y">
          {found.map((conversation) => (
            <li key={conversation.id}>
              <button
                type="button"
                data-testid="inbox-conversation-row"
                data-conversation-id={conversation.id}
                aria-current={conversation.id === openId}
                onClick={() => onOpen(conversation)}
                className={cn(
                  'w-full space-y-1 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  conversation.id === openId && 'lg:bg-muted/70'
                )}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn('truncate text-sm', conversation.unread_count > 0 ? 'font-semibold' : 'font-medium')}>
                    {conversationName(conversation)}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatMoment(conversation.last_message_at ?? conversation.created_at)}
                  </span>
                </span>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm text-muted-foreground">
                    {conversation.last_message_preview || t('empty.preview')}
                  </span>
                  {conversation.unread_count > 0 && (
                    <Badge className="shrink-0">
                      <span aria-hidden>{conversation.unread_count}</span>
                      <span className="sr-only">{t('unread', { count: conversation.unread_count })}</span>
                    </Badge>
                  )}
                </span>
                <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <StatusBadge status={conversation.status} />
                  {conversation.marketing_campaigns?.name && <span className="truncate">{conversation.marketing_campaigns.name}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}
