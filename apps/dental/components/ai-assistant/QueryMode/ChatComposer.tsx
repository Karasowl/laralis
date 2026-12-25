'use client'

/** Where the person writes or says the question */
import { forwardRef } from 'react'
import { useTranslations } from 'next-intl'
import { Send, Square } from 'lucide-react'
import { VoiceRecorder } from '../VoiceRecorder'
import { Notice } from './ChatMessages'

interface ChatComposerProps {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  onStop: () => void
  onTranscript: (text: string) => void
  busy: boolean
  /** The conversation is too long to go on */
  full: boolean
  compact: boolean
  voiceProblem: string | null
  onVoiceProblem: (message: string | null) => void
}

const sendButton =
  'inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'

export const ChatComposer = forwardRef<HTMLInputElement, ChatComposerProps>(function ChatComposer(
  { value, onChange, onSend, onStop, onTranscript, busy, full, compact, voiceProblem, onVoiceProblem },
  ref
) {
  const t = useTranslations('aiAssistant.query')
  const tCommon = useTranslations('common')
  const voice = <VoiceRecorder onTranscript={onTranscript} onError={onVoiceProblem} disabled={busy || full} compact={compact} />

  return (
    <div className="shrink-0 space-y-3 border-t bg-muted/30 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] group-data-[compact=true]/lara:py-2">
      {voiceProblem && <Notice text={voiceProblem} />}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          onSend()
        }}
      >
        <input
          ref={ref}
          type="text"
          enterKeyHint="send"
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={4000}
          placeholder={full ? t('tokenLimitReachedPlaceholder') : t('askQuestion')}
          aria-label={t('askQuestion')}
          disabled={full}
          className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-4 text-base placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50"
          data-testid="lara-query-input"
        />
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            className={`${sendButton} border bg-background hover:bg-muted`}
            aria-label={t('stop')}
            title={t('stop')}
            data-testid="lara-query-stop"
          >
            <Square className="h-5 w-5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!value.trim() || full}
            className={`${sendButton} bg-primary text-primary-foreground hover:bg-primary/90`}
            aria-label={t('sendQuery')}
            data-testid="lara-query-submit"
          >
            <Send className="h-5 w-5" />
          </button>
        )}
        {compact && voice}
      </form>

      {!compact && (
        <div className="flex items-center justify-center gap-3">
          <div className="h-px max-w-[60px] flex-1 bg-border" />
          <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {tCommon('or')}
          </span>
          <div className="h-px max-w-[60px] flex-1 bg-border" />
          {voice}
        </div>
      )}
    </div>
  )
})
