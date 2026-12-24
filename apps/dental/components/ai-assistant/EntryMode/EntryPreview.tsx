'use client'

/** Everything that will be saved, as the person reads it. Nothing is saved before they confirm it here */
import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { monthlyCents } from '@/lib/ai/entry/save'
import { cn } from '@/lib/utils'
import { EntryProblem, mainButton, plainButton } from './EntityFlow'
import type { EntryForm } from './use-entry-form'
import type { ValueFormat } from './use-value-format'

interface EntryPreviewProps extends ValueFormat {
  form: EntryForm
  onCancel: () => void
}

export function EntryPreview({ form, format, money, onCancel }: EntryPreviewProps) {
  const t = useTranslations('aiAssistant.entry')
  const tCommon = useTranslations('common')
  const { fields, data, step, problem, missing, goTo, save } = form
  const saving = step === 'saving'
  const title = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    title.current?.focus()
  }, [])

  // What the record gets without being asked: the monthly part of a cost, and the price of a treatment
  const notes: string[] = []
  if (data.frequency && data.amount_pesos && data.frequency.value !== 'monthly') {
    notes.push(t('perMonth', { amount: money(monthlyCents(Number(data.amount_pesos.value), String(data.frequency.value))) }))
  }
  if (data.service_id) {
    const price = Number(data.service_id.detail?.price_cents) || 0
    notes.push(price > 0 ? t('servicePrice', { price: money(price) }) : t('serviceWithoutPrice'))
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="lara-entry-preview-panel">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
        <h3 ref={title} tabIndex={-1} className="text-lg font-semibold outline-none">
          {t('preview')}
        </h3>
        <dl className="overflow-hidden rounded-lg border">
          {fields.map((field) => {
            const entry = data[field.name]
            return (
              <div key={field.name} className="flex justify-between gap-4 p-3 text-sm odd:bg-muted/30">
                <dt className="shrink-0 font-medium max-w-[45%]">{t(`fields.${field.name}`)}</dt>
                <dd
                  className={cn(
                    'min-w-0 text-right text-muted-foreground [overflow-wrap:anywhere]',
                    field.required && !entry && 'text-red-700 dark:text-red-300'
                  )}
                >
                  {entry ? format(field, entry) : t(field.required ? 'missing' : 'empty')}
                </dd>
              </div>
            )
          })}
        </dl>
        {notes.map((note) => (
          <p key={note} className="text-sm text-muted-foreground">
            {note}
          </p>
        ))}
        {problem && <EntryProblem text={problem} />}
      </div>

      <div className="flex shrink-0 flex-wrap gap-3 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 group-data-[compact=true]/lara:py-2">
        <button
          type="button"
          onClick={save}
          disabled={saving || missing.length > 0}
          data-testid="lara-entry-save"
          className={cn(mainButton, 'w-full sm:w-auto sm:flex-1')}
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{saving ? tCommon('saving') : t('confirmAndSave')}</span>
        </button>
        <button type="button" onClick={() => goTo(0)} disabled={saving} data-testid="lara-entry-restart" className={cn(plainButton, 'flex-1 sm:flex-none')}>
          {t('restart')}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} data-testid="lara-entry-cancel" className={cn(plainButton, 'sm:flex-none')}>
          {tCommon('cancel')}
        </button>
      </div>
    </div>
  )
}
