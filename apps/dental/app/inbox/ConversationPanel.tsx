'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowLeft, Bot, CheckCheck, Hand, Loader2, UserCheck, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { ActionDropdown } from '@/components/ui/ActionDropdown'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useMediaQuery } from '@/hooks/use-media-query'
import { usePermissions } from '@/hooks/use-permissions'
import { cn } from '@/lib/utils'
import { ConvertLeadDialog } from '@/components/inbox/ConvertLeadDialog'
import { Composer } from './Composer'
import { MessageList } from './MessageList'
import { StatusBadge } from './StatusBadge'
import { contactAddress, conversationName, type InboxAction, type InboxConversation, type InboxMessage } from './types'
import { sendToInbox, type Loaded } from './use-inbox'

interface ConversationPanelProps {
  conversation: InboxConversation
  messages: Loaded<InboxMessage[]>
  userId: string | undefined
  isDesktop: boolean
  draft: string
  onDraft: (draft: string) => void
  onBack: () => void
  onChange: (changes: Partial<InboxConversation>) => void
  onRefresh: () => Promise<unknown>
  onRetryMessages: () => void
  className?: string
}

export function ConversationPanel(props: ConversationPanelProps) {
  const { conversation, messages, userId, isDesktop, draft, onDraft, onBack, onChange, onRefresh, onRetryMessages } = props
  const t = useTranslations('inbox')
  const { can } = usePermissions()
  // The five buttons need room. Below this, they go in a menu.
  const isWide = useMediaQuery('(min-width: 1280px)')
  const [running, setRunning] = useState<InboxAction | null>(null)
  const [converting, setConverting] = useState(false)
  const { status, leads: lead, marketing_campaigns: campaign, assigned_user_id: assignedTo } = conversation
  const isClosed = status === 'closed'
  const isMine = Boolean(assignedTo) && assignedTo === userId
  const name = conversationName(conversation)

  const run = async (action: InboxAction) => {
    setRunning(action)
    const { ok, code, status: answer, data } = await sendToInbox(action, { conversationId: conversation.id })
    if (ok) onChange(data)
    else {
      toast.error(t(code === 'CONVERSATION_CLOSED' ? 'errors.closed' : answer === 403 ? 'errors.notAllowed' : 'errors.updateConversation'))
      await onRefresh()
    }
    setRunning(null)
  }

  const actions = [
    { id: 'assign', icon: UserCheck, label: t('actions.assign'), show: can('inbox.assign') && !isMine, onClick: () => run('assign') },
    {
      id: 'toggle-bot',
      icon: status === 'bot' ? Hand : Bot,
      label: t(status === 'bot' ? 'actions.takeOver' : 'actions.resumeBot'),
      show: can('inbox.assign'),
      onClick: () => run('toggle-bot'),
    },
    { id: 'transfer', icon: Users, label: t('actions.transfer'), show: can('inbox.transfer'), onClick: () => run('transfer') },
    {
      id: 'convert',
      icon: UserPlus,
      label: t('actions.convert'),
      show: can('patients.create') && !conversation.patients,
      onClick: () => setConverting(true),
    },
    { id: 'close', icon: CheckCheck, label: t('actions.close'), show: can('inbox.close'), onClick: () => run('close') },
  ].filter((action) => action.show && !isClosed)

  const details = [
    contactAddress(conversation),
    campaign?.name && `${t('labels.campaign')}: ${campaign.name}`,
    lead?.status && !conversation.patients && t.has(`leadStatus.${lead.status}`) && t(`leadStatus.${lead.status}`),
    conversation.patients && t('labels.patient'),
    t(isMine ? 'labels.assignedToYou' : assignedTo ? 'labels.assigned' : 'labels.unassigned'),
  ].filter(Boolean)

  return (
    <Card className={cn('flex flex-col overflow-hidden', props.className)}>
      <div className="flex items-start gap-2 border-b p-3 sm:p-4">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label={t('actions.back')} className="shrink-0 lg:hidden">
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </Button>
        <div className="min-w-0 flex-1 space-y-1 lg:space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="max-w-full truncate text-base font-semibold" data-testid="inbox-conversation-title">
              {name}
            </h2>
            <StatusBadge status={status} />
          </div>
          <p className="line-clamp-2 text-xs text-muted-foreground">{details.join(' · ')}</p>
          {isWide && actions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {actions.map(({ id, icon: Icon, label, onClick }) => (
                <Button
                  key={id}
                  variant={id === 'convert' ? 'default' : 'outline'}
                  data-testid={`inbox-action-${id}`}
                  onClick={onClick}
                  disabled={running !== null}
                  className="px-3"
                >
                  {running === id ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Icon className="mr-2 h-4 w-4" aria-hidden />
                  )}
                  <span>{label}</span>
                </Button>
              ))}
            </div>
          )}
        </div>
        {!isWide && actions.length > 0 && (
          <ActionDropdown
            triggerLabel={t('actions.more')}
            actions={actions.map(({ icon: Icon, label, onClick }) => ({ label, onClick, icon: <Icon className="h-4 w-4" /> }))}
          />
        )}
      </div>

      <MessageList messages={messages} onRetry={onRetryMessages} />

      {can('inbox.reply') ? (
        <Composer
          key={conversation.id}
          conversationId={conversation.id}
          isClosed={isClosed}
          draft={draft}
          onDraft={onDraft}
          sendsWithEnter={isDesktop}
          onStored={() => Promise.all([onRetryMessages(), onRefresh()])}
        />
      ) : (
        <p className="border-t p-4 text-sm text-muted-foreground">{t('composer.notAllowed')}</p>
      )}

      <ConvertLeadDialog
        open={converting}
        onOpenChange={setConverting}
        conversationId={conversation.id}
        defaultName={lead?.full_name || conversation.contact_name}
        defaultPhone={lead?.phone || contactAddress(conversation)}
        defaultEmail={lead?.email}
        onConverted={onRefresh}
      />
    </Card>
  )
}
