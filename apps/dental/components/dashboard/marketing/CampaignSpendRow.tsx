'use client'

import { useId, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import type { CampaignShare } from '@/lib/calc/campaign-shares'
import { formatDate } from '@/lib/format'
import type { CampaignOption, SpendExpense } from '@/lib/types/campaign-spend'
import { cn } from '@/lib/utils'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { TEXT_TONES } from '../panel/tones'
import { TOUCH_BUTTON } from '../panel/touch'
import { CampaignSpendSplit } from './CampaignSpendSplit'
import { useCampaignLabel } from './use-campaign-label'

/** Almost always it is one of the campaigns that are running, which come first. */
const FIRST_ONES = 4

interface CampaignSpendRowProps {
  expense: SpendExpense
  campaigns: CampaignOption[]
  /** False when it could not be saved */
  onSave: (shares: CampaignShare[]) => Promise<boolean>
}

/** One advertising expense: which campaigns it was for, or one touch to say it. */
export function CampaignSpendRow({ expense, campaigns, onSave }: CampaignSpendRowProps) {
  const t = useTranslations('dashboardComponents.campaignSpend')
  const tCommon = useTranslations('common')
  const locale = useLocale() === 'en' ? 'en' : 'es'
  const { format } = usePanelCurrency()
  const labelOf = useCampaignLabel()
  const id = useId()
  const box = useRef<HTMLLIElement>(null)
  const [mode, setMode] = useState<'choose' | 'split' | null>(null)
  const [showsAll, setShowsAll] = useState(false)
  const [saving, setSaving] = useState(false)

  const { shares, amount_cents, unlinked_cents, description, vendor } = expense
  const isWhole = shares.length === 1 && unlinked_cents === 0
  const shown = mode ?? (shares.length > 0 ? 'links' : 'choose')
  const others = campaigns.filter((campaign) => !isWhole || campaign.id !== shares[0].campaign_id)
  const offered = showsAll ? others : others.slice(0, FIRST_ONES)

  // The button that was pressed goes away, and the keyboard would go back to the start of the window
  const show = (next: typeof mode) => {
    setMode(next)
    box.current?.focus()
  }
  const save = async (next: CampaignShare[]) => {
    setSaving(true)
    const isSaved = await onSave(next)
    setSaving(false)
    if (isSaved) show(null)
  }

  return (
    <li
      ref={box}
      tabIndex={-1}
      aria-labelledby={id}
      aria-busy={saving}
      className="space-y-3 rounded-lg border p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
    >
      <div id={id} className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium [overflow-wrap:anywhere]">{description || vendor || t('noName')}</p>
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {formatDate(expense.expense_date, locale)}
            {description && vendor && ` · ${vendor}`}
          </p>
        </div>
        <p className="shrink-0 font-semibold tabular-nums">{format(amount_cents)}</p>
      </div>

      {shown === 'links' && (
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <dl className="min-w-0 flex-1 basis-48 space-y-1 text-sm">
            {shares.map((share) => (
              <div key={share.campaign_id} className="flex justify-between gap-3">
                <dt className="min-w-0 [overflow-wrap:anywhere]">{labelOf(campaigns.find(({ id: campaign }) => campaign === share.campaign_id))}</dt>
                <dd className="shrink-0 tabular-nums">{format(share.amount_cents)}</dd>
              </div>
            ))}
            {unlinked_cents > 0 && (
              <div className={cn('flex justify-between gap-3', TEXT_TONES.warning)}>
                <dt>{t('withoutCampaign')}</dt>
                <dd className="shrink-0 tabular-nums">{format(unlinked_cents)}</dd>
              </div>
            )}
          </dl>
          <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} onClick={() => show(isWhole ? 'choose' : 'split')}>
            {t('change')}
          </Button>
        </div>
      )}

      {shown === 'choose' && campaigns.length > 0 && (
        <div className="space-y-2">
          {others.length > 0 && <p id={`${id}-which`} className="text-sm text-muted-foreground">{t('which')}</p>}
          <div role="group" aria-labelledby={`${id}-which`} className="flex flex-wrap gap-2">
            {offered.map((campaign) => (
              <Button
                key={campaign.id}
                type="button"
                variant="outline"
                className="h-auto min-h-11 max-w-full whitespace-normal px-4 py-2 text-left [overflow-wrap:anywhere]"
                disabled={saving}
                onClick={() => save([{ campaign_id: campaign.id, amount_cents }])}
              >
                {labelOf(campaign)}
              </Button>
            ))}
            {offered.length < others.length && (
              <Button type="button" variant="ghost" className="px-4" onClick={() => { setShowsAll(true); box.current?.focus() }}>
                {t('showAll', { count: others.length })}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-x-2">
            <Button type="button" variant="link" className="h-auto min-h-11 whitespace-normal px-2 text-left" disabled={saving} onClick={() => show('split')}>
              {t('split')}
            </Button>
            {shares.length > 0 && (
              <>
                <Button type="button" variant="link" className="px-2" disabled={saving} onClick={() => save([])}>{t('leaveWithout')}</Button>
                <Button type="button" variant="link" className="px-2" disabled={saving} onClick={() => show(null)}>{tCommon('cancel')}</Button>
              </>
            )}
          </div>
        </div>
      )}

      {shown === 'split' && (
        <CampaignSpendSplit
          expense={expense}
          campaigns={campaigns}
          saving={saving}
          onSave={save}
          onWhole={() => show('choose')}
          onCancel={() => show(null)}
        />
      )}
      {saving && <p role="status" className="text-sm text-muted-foreground">{tCommon('saving')}</p>}
    </li>
  )
}
