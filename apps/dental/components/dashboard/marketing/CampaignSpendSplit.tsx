'use client'

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InputField, SelectField } from '@/components/ui/form-field'
import { findSharesProblem, sharedCents, type CampaignShare } from '@/lib/calc/campaign-shares'
import type { CampaignOption, SpendExpense } from '@/lib/types/campaign-spend'
import { cn } from '@/lib/utils'
import { parseGoalCents } from '../panel/goal-amount'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { TEXT_TONES } from '../panel/tones'
import { useCampaignLabel } from './use-campaign-label'

interface Part {
  key: number
  campaignId: string
  /** The amount as it was typed */
  typed: string
}

interface CampaignSpendSplitProps {
  expense: SpendExpense
  campaigns: CampaignOption[]
  saving: boolean
  onSave: (shares: CampaignShare[]) => void
  /** To link all of it to a single campaign instead */
  onWhole: () => void
  onCancel: () => void
}

/** How much of an expense was for each campaign, and how much is left while it is written. */
export function CampaignSpendSplit({ expense, campaigns, saving, onSave, onWhole, onCancel }: CampaignSpendSplitProps) {
  const t = useTranslations('dashboardComponents.campaignSpend')
  const tCommon = useTranslations('common')
  const { format } = usePanelCurrency()
  const labelOf = useCampaignLabel()
  const [parts, setParts] = useState<Part[]>(() =>
    expense.shares.length > 0
      ? expense.shares.map((share, key) => ({ key, campaignId: share.campaign_id, typed: (share.amount_cents / 100).toFixed(2) }))
      : [{ key: 0, campaignId: campaigns[0].id, typed: '' }]
  )
  const [wasChecked, setWasChecked] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const nextKey = useRef(parts.length)

  const cents = parts.map((part) => parseGoalCents(part.typed))
  const shares = parts.map(({ campaignId }, index) => ({ campaign_id: campaignId, amount_cents: cents[index] ?? 0 }))
  const leftCents = expense.amount_cents - sharedCents(shares)
  const isOver = leftCents < 0
  const unused = campaigns.filter((campaign) => !parts.some((part) => part.campaignId === campaign.id))

  // Each new part comes with a campaign, so what is missing is how much
  const lastKey = parts[parts.length - 1]?.key
  const newest = useRef(-1)
  useEffect(() => {
    if (lastKey === undefined || lastKey <= newest.current) return
    newest.current = lastKey
    Array.from(form.current?.querySelectorAll('input') ?? []).pop()?.focus()
  }, [lastKey])

  const change = (key: number, value: Partial<Part>) =>
    setParts((all) => all.map((part) => (part.key === key ? { ...part, ...value } : part)))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setWasChecked(true)
    const missing = cents.findIndex((amount) => !amount)
    if (missing >= 0) form.current?.querySelectorAll('input')[missing]?.focus()
    if (!saving && !findSharesProblem(shares, expense.amount_cents)) onSave(shares)
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-4">
      {parts.map((part, index) => (
        <div key={part.key} className="grid grid-cols-[1fr_auto] items-start gap-x-2 gap-y-3 sm:grid-cols-[1fr_9rem_auto]">
          <SelectField
            containerClassName="col-span-2 min-w-0 sm:col-span-1"
            className="h-auto min-h-11 gap-2 text-left [overflow-wrap:anywhere] [&>span]:line-clamp-none [&>svg]:shrink-0"
            label={t('campaign')}
            value={part.campaignId}
            onChange={(campaignId) => change(part.key, { campaignId })}
            // Without the ones of the other parts, so none is there twice
            options={campaigns
              .filter((campaign) => campaign.id === part.campaignId || unused.includes(campaign))
              .map((campaign) => ({ value: campaign.id, label: labelOf(campaign) }))}
            disabled={saving}
          />
          <InputField
            containerClassName="min-w-0"
            className="tabular-nums"
            label={t('amount')}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={part.typed}
            onChange={(event: ChangeEvent<HTMLInputElement>) => change(part.key, { typed: event.target.value })}
            error={cents[index] === null || (wasChecked && !cents[index]) ? t('amountError') : undefined}
            readOnly={saving}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="mt-6 sm:mt-7"
            aria-label={t('removePart', { campaign: labelOf(campaigns.find(({ id }) => id === part.campaignId)) })}
            disabled={saving}
            onClick={() => setParts((all) => all.filter(({ key }) => key !== part.key))}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ))}

      {unused.length > 0 && (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 gap-2 whitespace-normal px-4 py-2"
          disabled={saving}
          onClick={() => {
            setWasChecked(false)
            setParts((all) => [...all, { key: nextKey.current++, campaignId: unused[0].id, typed: '' }])
          }}
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t('addPart')}
        </Button>
      )}

      <div className="rounded-lg bg-muted/50 p-3 text-sm">
        <p role="status" className={cn('font-medium tabular-nums', TEXT_TONES[isOver ? 'bad' : leftCents > 0 ? 'warning' : 'good'])}>
          {isOver
            ? t('over', { amount: format(-leftCents), total: format(expense.amount_cents) })
            : leftCents > 0 ? t('left', { amount: format(leftCents) }) : t('nothingLeft')}
        </p>
        {leftCents > 0 && <p className="mt-1 text-xs text-muted-foreground">{t('leftHelp')}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving || isOver}>{tCommon('save')}</Button>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>{tCommon('cancel')}</Button>
        {expense.shares.length > 0 && (
          <Button type="button" variant="link" className="px-2" disabled={saving} onClick={() => onSave([])}>
            {t('leaveWithout')}
          </Button>
        )}
        <Button type="button" variant="link" className="h-auto min-h-11 whitespace-normal px-2 text-left" disabled={saving} onClick={onWhole}>
          {t('whole')}
        </Button>
      </div>
    </form>
  )
}
