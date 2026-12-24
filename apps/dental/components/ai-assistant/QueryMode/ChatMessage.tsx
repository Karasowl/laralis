'use client'

/** One message of the conversation, with its reasoning and the card that waits for an answer */
import { memo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react'
import { numberLocale } from '@/lib/ai/actions/text'
import { ActionConfirmCard } from '@/components/ui/action-confirm-card'
import { cn } from '@/lib/utils'
import { AudioPlayer } from '../AudioPlayer'
import { MessageContent } from '../MessageContent'
import type { LaraClinic } from '../types'
import type { ChatMessage as Message } from './use-lara-chat'

interface ChatMessageProps {
  message: Message
  index: number
  clinic: LaraClinic
  onConfirm: (messageId: string) => void
  onReject: (messageId: string) => void
}

function ResponseTime({ ms }: { ms: number }) {
  const locale = numberLocale(useLocale())
  const seconds = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'narrow',
    maximumFractionDigits: 1,
  }).format(ms / 1000)
  return <p className="mt-2 text-xs text-muted-foreground">{seconds}</p>
}

export const ChatMessage = memo(function ChatMessage({ message, index, clinic, onConfirm, onReject }: ChatMessageProps) {
  const t = useTranslations('aiAssistant')
  const [showThinking, setShowThinking] = useState(false)
  const { id, role, text, thinking, responseTimeMs, card } = message
  const isLara = role === 'assistant'

  return (
    <div
      className={cn(
        'flex flex-col gap-3 animate-in fade-in-0 slide-in-from-bottom-2 duration-200',
        isLara ? 'items-start' : 'items-end'
      )}
      data-testid={`lara-message-${role}`}
      data-lara-message-role={role}
      data-lara-message-index={index}
    >
      <div
        className={cn(
          'min-w-0 max-w-[95%] rounded-2xl shadow-sm transition-shadow duration-200 hover:shadow-md sm:max-w-[80%]',
          isLara ? 'border bg-muted/50 px-4 py-3 text-foreground sm:px-5 sm:py-4' : 'bg-primary px-4 py-3 text-primary-foreground'
        )}
      >
        {isLara && (
          <div className="mb-2 flex flex-wrap items-center gap-x-4">
            <span className="text-xs font-medium text-primary">Lara</span>
            {text && <AudioPlayer text={text} currency={clinic.currency} />}
            {thinking && (
              <button
                type="button"
                onClick={() => setShowThinking(!showThinking)}
                aria-expanded={showThinking}
                className="-my-2 inline-flex min-h-11 items-center gap-1 rounded text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Sparkles className="h-3 w-3" />
                {showThinking ? t('query.hideThinking') : t('query.showThinking')}
                {showThinking ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
            )}
          </div>
        )}

        {thinking && showThinking && (
          <div className="mb-3 rounded border-l-2 border-primary/40 bg-primary/10 p-2 text-xs text-foreground/80 dark:bg-primary/20">
            <p className="mb-1 font-medium">{t('query.thinkingProcess')}:</p>
            <p className="whitespace-pre-wrap break-words">{thinking}</p>
          </div>
        )}

        <MessageContent text={text} role={role} />
        {isLara && responseTimeMs !== undefined && <ResponseTime ms={responseTimeMs} />}
      </div>

      {card && (
        <ActionConfirmCard
          suggestion={card.suggestion}
          clinic={clinic}
          saving={card.saving}
          problem={card.problem}
          onConfirm={() => onConfirm(id)}
          onReject={() => onReject(id)}
        />
      )}
    </div>
  )
})
