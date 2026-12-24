'use client'

/** Title of the conversation and its controls. On phones the long ones go on a second line */
import { useMemo, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, ChevronLeft, ChevronRight, Download, Menu, MessageSquare, Minimize2, RotateCcw, X } from 'lucide-react'
import { calculateConversationTokens, getTokenUsageStatus } from '@/lib/ai/token-counter'
import { cn } from '@/lib/utils'
import { iconButton } from '../AssistantDialog'
import type { AnswerMode } from './chat-api'
import type { ChatMessage } from './use-lara-chat'

export type TokenUsage = ReturnType<typeof getTokenUsageStatus>

export const useTokenUsage = (messages: ChatMessage[], model: AnswerMode): TokenUsage =>
  useMemo(() => getTokenUsageStatus(calculateConversationTokens(messages), model), [messages, model])

function UsageMeter({ usage: { percentage, status } }: { usage: TokenUsage }) {
  const t = useTranslations('aiAssistant.query')
  const critical = status === 'critical'
  return (
    <div
      role="img"
      aria-label={t('usage', { percentage })}
      title={t('usage', { percentage })}
      className="flex h-11 items-center gap-2 rounded-lg border bg-background/50 px-3"
    >
      {critical && <AlertTriangle className="h-4 w-4 animate-pulse text-destructive" />}
      <span className={cn('text-xs font-medium sm:text-sm', critical ? 'text-destructive' : 'text-muted-foreground')}>
        {percentage}%
      </span>
      {/* On phones and next to the sidebar the others need the room more */}
      <div className="hidden h-2 w-16 overflow-hidden rounded-full bg-muted sm:block lg:hidden">
        <div
          className={cn('h-full transition-all duration-300', critical ? 'bg-destructive' : 'bg-primary')}
          style={{ width: `${Math.min(percentage, 100)}%` }}
        />
      </div>
    </div>
  )
}

interface ChatHeaderProps {
  title: string
  usage: TokenUsage
  model: AnswerMode
  onModelChange: (model: AnswerMode) => void
  busy: boolean
  sidebarOpen: boolean
  onToggleSidebar: () => void
  onOpenHistory: () => void
  onNew: () => void
  /** Absent when the person may not export */
  onExport?: () => void
  exporting: boolean
  onClose: () => void
}

export function ChatHeader({
  title,
  usage,
  model,
  onModelChange,
  busy,
  sidebarOpen,
  onToggleSidebar,
  onOpenHistory,
  onNew,
  onExport,
  exporting,
  onClose,
}: ChatHeaderProps) {
  const t = useTranslations('aiAssistant.query')

  const settings: ReactNode = (
    <>
      <UsageMeter usage={usage} />
      <select
        value={model}
        onChange={(event) => onModelChange(event.target.value as AnswerMode)}
        disabled={busy}
        aria-label={t('modelLabel')}
        className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary md:flex-none"
      >
        <option value="kimi-k2-thinking">{t('modelDeep')}</option>
        <option value="moonshot-v1-32k">{t('modelFast')}</option>
      </select>
    </>
  )

  return (
    <header className="shrink-0 border-b bg-gradient-to-r from-primary/5 to-secondary/5 px-2 py-2 backdrop-blur-xl dark:from-primary/10 dark:to-secondary/10 sm:px-4 lg:px-6 lg:py-4 group-data-[compact=true]/lara:py-0">
      <div className="flex items-center gap-1 sm:gap-2">
        <button type="button" onClick={onOpenHistory} className={cn(iconButton, 'lg:hidden')} aria-label={t('history.title')}>
          <Menu className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onToggleSidebar}
          className={cn(iconButton, 'hidden lg:inline-flex')}
          aria-label={sidebarOpen ? t('history.hideSidebar') : t('history.showSidebar')}
          aria-expanded={sidebarOpen}
        >
          {sidebarOpen ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
        </button>

        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-base font-bold sm:text-xl group-data-[compact=true]/lara:text-base">
            <MessageSquare aria-hidden className="hidden h-6 w-6 shrink-0 sm:block" />
            <span className="truncate" title={title}>
              {title}
            </span>
          </h2>
          <p className="hidden truncate text-sm text-muted-foreground lg:block group-data-[compact=true]/lara:hidden">{t('subtitle')}</p>
        </div>

        <div className="hidden items-center gap-2 md:flex">{settings}</div>
        <button
          type="button"
          onClick={onNew}
          className={iconButton}
          aria-label={t('newConversation')}
          title={t('newConversation')}
          data-testid="lara-new-conversation"
        >
          <RotateCcw className="h-5 w-5" />
        </button>
        {onExport && (
          <button
            type="button"
            onClick={onExport}
            disabled={exporting}
            className={cn(iconButton, 'hidden sm:inline-flex')}
            aria-label={t('exportForAI')}
            title={t('exportForAI')}
          >
            <Download className={cn('h-5 w-5', exporting && 'animate-pulse')} />
          </button>
        )}
        <button type="button" onClick={onClose} className={iconButton} aria-label={t('history.close')}>
          <Minimize2 className="h-5 w-5 sm:hidden" />
          <X className="hidden h-6 w-6 sm:block" />
        </button>
      </div>

      <div className="mt-2 flex items-center gap-2 px-1 md:hidden group-data-[compact=true]/lara:hidden">{settings}</div>
    </header>
  )
}
