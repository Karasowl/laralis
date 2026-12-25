'use client'

import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { MessageCircle } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useWorkspace } from '@/contexts/workspace-context'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useUnsavedWork } from '@/hooks/use-unsaved-work'
import { cn } from '@/lib/utils'
import { ConversationList } from './ConversationList'
import { ConversationPanel } from './ConversationPanel'
import type { InboxConversation } from './types'
import { sendToInbox, useInbox } from './use-inbox'

const PARAM = 'conversation'

// It ends right above the button of Lara, so nothing is covered and the page does not scroll.
const DESKTOP_HEIGHT = 'lg:h-[calc(100dvh-17rem)] lg:min-h-[26rem]'
const PHONE_HEIGHT = 'h-[calc(100dvh-12rem)] min-h-80'

/** On a computer, the list next to a conversation. On a phone, one or the other. */
export default function InboxClient() {
  const t = useTranslations('inbox')
  const { currentClinic, user } = useWorkspace()
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  // In the address, so reloading and going back do what one expects.
  const chosenId = useSearchParams().get(PARAM)
  const [firstId, setFirstId] = useState<string | null>(null)
  const openId = chosenId ?? (isDesktop ? firstId : null)
  const inbox = useInbox(currentClinic?.id, openId)
  const { conversations, change } = inbox
  const rows = conversations && 'data' in conversations ? conversations.data : null
  const open = rows?.find((conversation) => conversation.id === openId)

  const [search, setSearch] = useState('')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  useUnsavedWork(Object.values(drafts).some((draft) => draft.trim() !== ''))
  const cameFromList = useRef(false)
  const listScroll = useRef(0)

  useEffect(() => {
    setFirstId((previous) => (rows?.some((row) => row.id === previous) ? previous : rows?.[0]?.id ?? null))
  }, [rows])

  useEffect(() => {
    if (!open?.unread_count) return
    change(open.id, { unread_count: 0 })
    void sendToInbox('mark-read', { conversationId: open.id })
  }, [change, open?.id, open?.unread_count])

  // Going back to the list returns to the row that was being read.
  useEffect(() => {
    if (!isDesktop && !chosenId) window.scrollTo(0, listScroll.current)
  }, [chosenId, isDesktop])

  const show = ({ id }: InboxConversation) => {
    listScroll.current = window.scrollY
    const address = `${window.location.pathname}?${PARAM}=${id}`
    if (isDesktop) window.history.replaceState(null, '', address)
    else {
      cameFromList.current = true
      window.history.pushState(null, '', address)
      window.scrollTo(0, 0)
    }
  }

  const back = () => {
    if (cameFromList.current) window.history.back()
    else window.history.replaceState(null, '', window.location.pathname)
    cameFromList.current = false
  }

  const isReading = Boolean(open) && !isDesktop
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4 p-4 sm:pb-28 lg:p-6" data-testid="inbox-page">
      <PageHeader title={t('title')} subtitle={t('subtitle')} className={cn(isReading && 'hidden')} />
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <ConversationList
          conversations={conversations}
          openId={openId}
          onOpen={show}
          onRetry={inbox.refresh}
          search={search}
          onSearch={setSearch}
          className={cn(DESKTOP_HEIGHT, isReading && 'hidden')}
        />
        {open ? (
          <ConversationPanel
            key={open.id}
            conversation={open}
            messages={inbox.messages}
            userId={user?.id}
            isDesktop={isDesktop}
            draft={drafts[open.id] ?? ''}
            onDraft={(draft) => setDrafts((previous) => ({ ...previous, [open.id]: draft }))}
            onBack={back}
            onChange={(changes) => change(open.id, changes)}
            onRefresh={inbox.refresh}
            onRetryMessages={inbox.loadMessages}
            className={cn(PHONE_HEIGHT, DESKTOP_HEIGHT)}
          />
        ) : (
          rows && (
            <Card className={cn('hidden items-center justify-center lg:flex', DESKTOP_HEIGHT)}>
              <EmptyState
                icon={<MessageCircle />}
                title={t('emptyConversation.title')}
                description={t('emptyConversation.description')}
              />
            </Card>
          )
        )}
      </div>
    </div>
  )
}
