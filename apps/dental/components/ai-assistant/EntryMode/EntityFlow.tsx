'use client'

/** Asks for the data of one record, one field at a time */
import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { AlertCircle, Loader2, Send } from 'lucide-react'
import { hintOf, type EntryField } from '@/lib/ai/contexts/EntityContextBuilder'
import { cn } from '@/lib/utils'
import { VoiceRecorder } from '../VoiceRecorder'
import type { EntryForm } from './use-entry-form'
import type { ValueFormat } from './use-value-format'

interface EntityFlowProps {
  form: EntryForm
  format: ValueFormat['format']
  /** The microphone goes next to the text field */
  short: boolean
  onCancel: () => void
}

export const plainButton =
  'inline-flex min-h-11 items-center justify-center rounded-lg border px-4 py-2 text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 sm:text-base'
export const mainButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'

export function EntryProblem({ text }: { text: string }) {
  return (
    <div
      role="alert"
      data-testid="lara-entry-error"
      className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="min-w-0 break-words">{text}</p>
    </div>
  )
}

const KEYBOARDS: Partial<Record<EntryField['kind'], 'decimal' | 'tel' | 'email'>> = {
  money: 'decimal',
  number: 'decimal',
  phone: 'tel',
  email: 'email',
}

/** "5 años" needs letters */
const keyboardOf = (field: EntryField) => (field.kind === 'number' && field.step ? undefined : KEYBOARDS[field.kind])

export function EntityFlow({ form, format, short, onCancel }: EntityFlowProps) {
  const t = useTranslations('aiAssistant.entry')
  const tCommon = useTranslations('common')
  const tMessages = useTranslations('aiAssistant.messages')
  const { fields, field, index, data, messages, draft, setDraft, reading, problem, setProblem, answer, next, goTo } = form
  const input = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const current = data[field.name]
  const progress = Math.round((index / fields.length) * 100)
  const position = t('progress', { completed: index + 1, total: fields.length })

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [messages, problem])

  // The person goes on writing without looking for the field again
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) input.current?.focus()
  }, [])

  // An answer that came back is selected: writing replaces it, and a tap corrects it
  const sent = useRef('')
  useEffect(() => {
    const box = input.current
    if (!reading && box && box.value !== '' && box.value === sent.current && document.activeElement === box) box.select()
  }, [reading])

  const voice = <VoiceRecorder onTranscript={answer} onError={setProblem} disabled={reading} compact={short} />

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="lara-entry-flow">
      <div className="shrink-0 space-y-3 p-4 pb-2 sm:px-6 group-data-[compact=true]/lara:py-1">
        <div className="space-y-2 group-data-[compact=true]/lara:hidden">
          <div className="flex justify-between text-sm">
            <span>{position}</span>
            <span className="font-medium">{progress}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={position}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full bg-gradient-to-r from-primary to-secondary transition-all duration-500" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg bg-primary/10 p-3 dark:bg-primary/20 group-data-[compact=true]/lara:py-1">
          <div className="min-w-0">
            <p className="text-xs text-foreground/80 group-data-[compact=true]/lara:hidden">{tMessages('currentField')}</p>
            <p className="font-medium" data-testid="lara-entry-current-field" data-field={field.name}>
              {t(`fields.${field.name}`)}
              {!field.required && <span className="ml-2 text-xs font-normal text-foreground/80">({t('optional')})</span>}
            </p>
            <p className="break-words text-xs text-foreground/80 group-data-[compact=true]/lara:hidden">
              {current ? t('currentValue', { value: format(field, current) }) : t(`hints.${hintOf(field)}`)}
            </p>
          </div>
          {index > 0 && (
            <button type="button" onClick={() => goTo(index - 1)} disabled={reading} className={cn(plainButton, 'shrink-0 border-primary/40 px-3 text-xs')}>
              {tMessages('previousField')}
            </button>
          )}
        </div>
      </div>

      <div
        ref={log}
        role="log"
        aria-label={t('conversation')}
        aria-busy={reading}
        tabIndex={0}
        className="mx-4 min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain rounded-lg border p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:mx-6"
      >
        {messages.map(({ id, role, text }) => (
          <div key={id} className={cn('flex animate-in fade-in-0 slide-in-from-bottom-2 duration-200', role === 'user' ? 'justify-end' : 'justify-start')}>
            <p
              className={cn(
                'max-w-[85%] rounded-2xl px-4 py-2 text-sm [overflow-wrap:anywhere]',
                role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted/50 text-foreground'
              )}
            >
              {text}
            </p>
          </div>
        ))}
      </div>

      <div className="shrink-0 space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 group-data-[compact=true]/lara:space-y-2 group-data-[compact=true]/lara:py-2">
        {problem && <EntryProblem text={problem} />}
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            sent.current = draft.trim()
            void answer(draft)
          }}
        >
          <input
            ref={input}
            type="text"
            inputMode={keyboardOf(field)}
            enterKeyHint="send"
            autoComplete="off"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={2000}
            placeholder={t('textInputPlaceholder')}
            aria-label={t(`fields.${field.name}`)}
            data-testid="lara-entry-input"
            className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-4 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <button
            type="submit"
            // Keeps the keyboard of the phone open for the next field
            onMouseDown={(event) => event.preventDefault()}
            disabled={reading || !draft.trim()}
            aria-label={t('sendText')}
            data-testid="lara-entry-submit"
            className={cn(mainButton, 'w-14 shrink-0 px-0')}
          >
            {reading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
          </button>
          {short && voice}
        </form>

        {!short && (
          <>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="flex-1 border-t" />
              <span>{tCommon('or')}</span>
              <span className="flex-1 border-t" />
            </div>
            {voice}
          </>
        )}

        <div className="flex gap-2 group-data-[compact=true]/lara:hidden sm:gap-3">
          <button
            type="button"
            onClick={next}
            disabled={reading || (field.required && !current)}
            data-testid="lara-entry-skip-field"
            className={cn(plainButton, 'min-w-0 flex-1 px-2')}
          >
            {t(current ? 'keepField' : field.required ? 'requiredField' : 'skipField')}
          </button>
          <button
            type="button"
            onClick={form.showPreview}
            disabled={reading || Object.keys(data).length === 0}
            data-testid="lara-entry-preview"
            className={cn(plainButton, 'min-w-0 px-2 sm:px-4')}
          >
            {t('preview')}
          </button>
          <button type="button" onClick={onCancel} data-testid="lara-entry-cancel" className={cn(plainButton, 'min-w-0 px-2 sm:px-4')}>
            {tCommon('cancel')}
          </button>
        </div>
      </div>
    </div>
  )
}
