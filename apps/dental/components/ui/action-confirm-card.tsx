'use client'

/**
 * Card of something Lara proposes. It lists exactly what will be saved, and nothing is saved until
 * the person confirms. The server does nothing if the data changed in the meantime.
 */
import { useId, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { ArrowRight, CheckCircle, Loader2, XCircle } from 'lucide-react'
import type { ActionChange } from '@/lib/ai/actions/changes'
import { changePercent, formatPercent, formatValue, numberLocale, type ActionText } from '@/lib/ai/actions/text'
import type { ActionSuggestion } from '@/lib/ai/types'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { Card } from './card'

interface ActionConfirmCardProps {
  suggestion: ActionSuggestion
  clinic: { id: string; currency?: string; locale?: string }
  /** Gets the text that tells what was done */
  onDone: (message: string) => void
  onReject: () => void
}

/** Rows shown before "see all" */
const FIRST_CHANGES = 6
/** Problems that may go away by trying again */
const RETRYABLE = ['SAVE_FAILED', 'OFFLINE']

const CHANGES_DATA = [
  'update_service_price', 'adjust_service_margin', 'bulk_update_prices', 'create_expense', 'update_time_settings',
]

async function confirmAction(suggestion: ActionSuggestion, clinicId: string): Promise<string> {
  let response: Response
  try {
    response = await fetch(`/api/actions/${suggestion.action.replace(/_/g, '-')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...suggestion.params,
        clinic_id: clinicId,
        suggestion_id: suggestion.id,
        shown: suggestion.preview.changes,
      }),
    })
  } catch {
    throw new Error('OFFLINE')
  }
  if (response.status === 401) throw new Error('SIGNED_OUT')
  if (response.status === 403) throw new Error('FORBIDDEN')
  const body = await response.json().catch(() => null)
  if (!response.ok || !body?.success) throw new Error(body?.error?.code ?? 'SAVE_FAILED')
  return body.data.result.message
}

function ChangeRow({ change, text }: { change: ActionChange; text: ActionText }) {
  const percent = changePercent(change)
  return (
    <li className="flex items-center justify-between gap-3 rounded-lg border bg-card/50 p-3">
      <div className="min-w-0">
        <p className="break-words text-sm font-medium">{change.label ?? text.t(`actions.fields.${change.field}`)}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm">
          {change.before && (
            <>
              <span className="text-muted-foreground">
                <span className="sr-only">{text.t('actions.before')} </span>
                {formatValue(change.before, text)}
              </span>
              <ArrowRight aria-hidden className="h-3 w-3 shrink-0 text-muted-foreground" />
              <span className="sr-only">{text.t('actions.after')}</span>
            </>
          )}
          <span className="break-words font-semibold">{formatValue(change.after, text)}</span>
        </p>
      </div>
      {percent !== null && (
        <span
          className={cn(
            'shrink-0 text-sm font-semibold',
            percent >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
          )}
        >
          {percent > 0 ? '+' : ''}
          {formatPercent(percent, text.locale)}
        </span>
      )}
    </li>
  )
}

export function ActionConfirmCard({ suggestion, clinic, onDone, onReject }: ActionConfirmCardProps) {
  const translate = useTranslations('aiAssistant')
  const t = translate as unknown as ActionText['t']
  const locale = numberLocale(useLocale())
  const titleId = useId()
  const [saving, setSaving] = useState(false)
  // Two quick taps arrive before the button is disabled
  const busy = useRef(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)

  const { action, preview } = suggestion
  const text: ActionText = {
    t,
    locale,
    money: (cents) => formatCurrency(cents, { currency: clinic.currency ?? 'MXN', locale: clinic.locale ?? 'es-MX' }),
  }
  const changes = preview.changes.filter((change) => !change.effect)
  const effects = preview.changes.filter((change) => change.effect)
  const shown = showAll ? changes : changes.slice(0, FIRST_CHANGES)
  const savesData = CHANGES_DATA.includes(action)

  const confirm = async () => {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    setProblem(null)
    try {
      onDone(await confirmAction(suggestion, clinic.id))
    } catch (error) {
      console.error('[Lara] The action failed:', error)
      setProblem((error as Error).message)
      busy.current = false
      setSaving(false)
    }
  }

  return (
    <Card
      role="group"
      aria-labelledby={titleId}
      className="w-full max-w-lg border-2 border-primary/20 bg-gradient-to-br from-primary/5 to-primary/10 dark:from-primary/10 dark:to-primary/20"
      data-testid="lara-action-card"
    >
      <div className="space-y-4 p-4 sm:p-6">
        <div>
          <p className="text-sm text-muted-foreground">{t('actions.suggestion')}</p>
          <h3 id={titleId} className="break-words text-lg font-semibold">
            {t(`actions.names.${action}`)}
            {preview.subject && `: ${preview.subject}`}
            {changes.length > 1 && changes[0].label && ` (${changes.length})`}
          </h3>
        </div>

        {changes.length > 0 && (
          <ul className="space-y-2">
            {shown.map((change, index) => (
              <ChangeRow key={index} change={change} text={text} />
            ))}
          </ul>
        )}
        {changes.length > FIRST_CHANGES && (
          <Button variant="ghost" size="sm" className="min-h-11 w-full" onClick={() => setShowAll(!showAll)}>
            {showAll ? t('actions.less') : t('actions.more', { count: changes.length })}
          </Button>
        )}

        {effects.length > 0 && (
          <div>
            <h4 className="mb-2 text-sm font-semibold">{t('actions.effects')}</h4>
            <ul className="space-y-2">
              {effects.map((change, index) => (
                <ChangeRow key={index} change={change} text={text} />
              ))}
            </ul>
          </div>
        )}
        {!savesData && <p className="text-sm text-muted-foreground">{t('actions.readOnly')}</p>}

        {problem && (
          <div
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300"
            data-testid="lara-action-error"
          >
            <p className="flex items-center gap-2 font-semibold">
              <XCircle className="h-4 w-4 shrink-0" />
              {t('actions.error')}
            </p>
            <p className="mt-1">{t(`actions.errors.${problem}`)}</p>
          </div>
        )}

        <div className="flex gap-3">
          {(!problem || RETRYABLE.includes(problem)) && (
            <Button
              onClick={confirm}
              disabled={saving}
              className="h-11 min-w-0 flex-1 px-3"
              data-testid="lara-action-confirm"
            >
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <CheckCircle className="mr-2 h-4 w-4 shrink-0" />
              )}
              {saving ? t(savesData ? 'actions.executing' : 'actions.running') : t(problem ? 'actions.retry' : 'actions.confirm')}
            </Button>
          )}
          <Button
            onClick={onReject}
            disabled={saving}
            variant="outline"
            className="h-11 min-w-0 flex-1 px-3"
            data-testid="lara-action-reject"
          >
            <XCircle className="mr-2 h-4 w-4 shrink-0" />
            {t(problem ? 'actions.cancel' : 'actions.reject')}
          </Button>
        </div>
      </div>
    </Card>
  )
}
