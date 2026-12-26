'use client'

import { useEffect, useId, useState, type FormEvent } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { PendingOutsideWork } from '@/app/api/expenses/outside-work/outside-expenses'
import { useLastShown } from '@/app/treatments/components/window-helpers'
import { Checkbox } from '@/components/ui/checkbox'
import { FormModal } from '@/components/ui/form-modal'
import { NumericInput } from '@/components/ui/numeric-input'
import { useSaveOutsideWork, type OutsidePayment } from '@/hooks/use-outside-work'
import { formatDate } from '@/lib/format'
import { centsToPesos, formatCurrency } from '@/lib/money'

interface OutsideWorkDialogProps {
  clinicId?: string
  /** What is not written down, or null while it is closed */
  items: PendingOutsideWork[] | null
  /** Right after a treatment is done. The list of what is behind reads in another way */
  isQuestion?: boolean
  onClose: () => void
  onSaved?: () => void
}

interface Answer {
  isPaid: boolean
  pesos: number | ''
}

const wordsOf = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/)
const saysTheSame = (work: string, service: string) => {
  const words = wordsOf(work)
  return wordsOf(service).every((word) => word.length < 4 || words.includes(word))
}

const keyOf = ({ treatment_id, supply_id }: PendingOutsideWork) => `${treatment_id}:${supply_id}`

/** Lab and specialists of the treatments. Each one that is marked becomes an expense, with what was paid */
export function OutsideWorkDialog({ clinicId, items, isQuestion = false, onClose, onSaved }: OutsideWorkDialogProps) {
  const t = useTranslations('expenses.outsideWork')
  const locale = useLocale() === 'en' ? 'en' : 'es'
  const formId = useId()
  const save = useSaveOutsideWork(clinicId)
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [isSaving, setIsSaving] = useState(false)
  const [showsErrors, setShowsErrors] = useState(false)
  const rows = useLastShown(items) ?? []

  // Everything comes marked, because a treatment that was charged paid for it
  useEffect(() => {
    if (!items) return
    setShowsErrors(false)
    setAnswers(Object.fromEntries(items.map((item) =>
      [keyOf(item), { isPaid: true, pesos: centsToPesos(item.missing_cents) }])))
  }, [items])

  const answerOf = (item: PendingOutsideWork): Answer =>
    answers[keyOf(item)] ?? { isPaid: true, pesos: centsToPesos(item.missing_cents) }
  const change = (item: PendingOutsideWork, edit: Partial<Answer>) =>
    setAnswers((before) => ({ ...before, [keyOf(item)]: { ...answerOf(item), ...edit } }))
  const markAll = (isPaid: boolean) =>
    setAnswers(Object.fromEntries(rows.map((item) => [keyOf(item), { ...answerOf(item), isPaid }])))

  const chosen = rows.filter((item) => answerOf(item).isPaid)
  const totalCents = chosen.reduce((sum, item) => sum + Math.round(Number(answerOf(item).pesos) * 100), 0)

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    if (isSaving) return
    const empty = chosen.find((item) => answerOf(item).pesos === '')
    if (empty || chosen.length === 0) {
      setShowsErrors(true)
      if (empty) document.getElementById(`${formId}-${keyOf(empty)}`)?.focus()
      return
    }
    setIsSaving(true)
    const payments: OutsidePayment[] = chosen.map((item) => ({
      treatment_id: item.treatment_id,
      supply_id: item.supply_id,
      amount_cents: Math.round(Number(answerOf(item).pesos) * 100),
    }))
    const ok = await save(payments)
    setIsSaving(false)
    if (!ok) return
    onClose()
    onSaved?.()
  }

  return (
    <FormModal
      open={items !== null}
      onOpenChange={(open) => { if (!open && !isSaving) onClose() }}
      title={isQuestion ? t('question', { count: rows.length }) : t('listTitle')}
      description={isQuestion ? t('questionHint') : t('listHint')}
      onSubmit={submit}
      isSubmitting={isSaving}
      cancelLabel={isQuestion ? t('notYet') : t('later')}
      submitLabel={isQuestion ? t('yes', { count: chosen.length }) : t('save', { count: chosen.length })}
      maxWidth="lg"
    >
      <div className="space-y-3">
        {rows.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
              <Checkbox
                checked={chosen.length === rows.length ? true : chosen.length === 0 ? false : 'indeterminate'}
                onCheckedChange={(checked) => markAll(checked === true)}
              />
              {t('all', { count: rows.length })}
            </label>
            <span className="font-semibold tabular-nums">{t('total', { amount: formatCurrency(totalCents) })}</span>
          </div>
        )}

        <ul className="divide-y rounded-lg border">
          {rows.map((item) => {
            const { isPaid, pesos } = answerOf(item)
            const id = `${formId}-${keyOf(item)}`
            const isEmpty = showsErrors && isPaid && pesos === ''
            const before = item.expected_cents - item.missing_cents
            // Many services have the name of the work that they send out
            const isSameName = saysTheSame(item.name, item.service_name)
            const details = [!isSameName && item.service_name, item.patient_name, formatDate(item.date, locale)].filter(Boolean)
            return (
              <li key={keyOf(item)} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
                <label className="flex min-h-11 min-w-0 flex-1 basis-52 cursor-pointer items-center gap-3">
                  <Checkbox checked={isPaid} onCheckedChange={(checked) => change(item, { isPaid: checked === true })} />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="block text-sm font-medium">{item.name}</span>
                    <span className="block text-xs text-muted-foreground">{details.join(', ')}</span>
                    {before > 0 && (
                      <span className="block text-xs text-muted-foreground">{t('before', { amount: formatCurrency(before) })}</span>
                    )}
                  </span>
                </label>
                <div className="ml-auto flex items-center gap-2">
                  <span aria-hidden="true" className="text-sm text-muted-foreground">$</span>
                  <NumericInput
                    id={id}
                    aria-label={t('amountOf', { name: item.name })}
                    aria-invalid={isEmpty || undefined}
                    aria-describedby={isEmpty ? `${id}-error` : undefined}
                    className="h-11 w-28 text-right tabular-nums"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={pesos}
                    disabled={!isPaid}
                    onChange={(value) => change(item, { pesos: value })}
                  />
                </div>
                {isEmpty && <p id={`${id}-error`} className="w-full text-right text-xs text-destructive">{t('amountRequired')}</p>}
              </li>
            )
          })}
        </ul>

        {showsErrors && chosen.length === 0 && <p role="alert" className="text-sm text-destructive">{t('chooseOne')}</p>}
        <p className="text-xs text-muted-foreground">{t('zeroHint')}</p>
      </div>
    </FormModal>
  )
}
