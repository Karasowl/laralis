'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SimpleModal } from '@/components/ui/form-modal'
import { Skeleton } from '@/components/ui/skeleton'
import { useApi } from '@/hooks/use-api'
import type { CampaignShare } from '@/lib/calc/campaign-shares'
import type { CampaignSpend, SpendExpense } from '@/lib/types/campaign-spend'
import { cn } from '@/lib/utils'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { PanelError } from '../panel/PanelNotices'
import { NOTE_TONES } from '../panel/tones'
import { usePanelQuery } from '../panel/use-panel-query'
import { CampaignSpendRow } from './CampaignSpendRow'

const ADDRESS = '/api/marketing/campaigns/spend'

export interface CampaignSpendProps {
  clinicId: string
  /** YYYY-MM-DD, both ends included */
  period: { from: string; to: string }
  /** The return of the campaigns on screen was measured with the links of before */
  onSpendChanged?: () => void
}

interface CampaignSpendDialogProps extends CampaignSpendProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** The advertising expenses of the period, to say which campaign each one was for. */
export function CampaignSpendDialog({ open, onOpenChange, ...spend }: CampaignSpendDialogProps) {
  const t = useTranslations('dashboardComponents.campaignSpend')
  return (
    <SimpleModal open={open} onOpenChange={onOpenChange} title={t('title')} description={t('description')} maxWidth="2xl">
      <SpendList {...spend} />
    </SimpleModal>
  )
}

/** Mounted only while the window is open. */
function SpendList({ clinicId, period, onSpendChanged }: CampaignSpendProps) {
  const t = useTranslations('dashboardComponents.campaignSpend')
  const { format } = usePanelCurrency()
  const query = usePanelQuery<{ data: CampaignSpend }>(
    `${ADDRESS}?clinicId=${clinicId}&startDate=${period.from}&endDate=${period.to}`
  )
  const { put } = useApi<{ data: SpendExpense }>(ADDRESS)
  const read = query.data?.data
  // What was just saved, until the list that came before it is read again
  const [saved, setSaved] = useState<Record<string, { expense: SpendExpense; before?: CampaignSpend }>>({})
  // Nothing moves under the finger while the person goes down the list
  const order = useRef<string[]>([])

  if (query.failed) return <PanelError onRetry={query.retry} />
  if (!read) {
    return (
      <div className="space-y-3" aria-busy="true">
        {[1, 2, 3].map((item) => <Skeleton key={item} className="h-36" />)}
      </div>
    )
  }

  for (const { id } of read.expenses) if (!order.current.includes(id)) order.current.push(id)
  const expenses = read.expenses
    .map((expense) => (saved[expense.id]?.before === read ? saved[expense.id].expense : expense))
    .sort((a, b) => order.current.indexOf(a.id) - order.current.indexOf(b.id))
  const toLink = expenses.filter((expense) => expense.unlinked_cents > 0)

  const save = async ({ id, amount_cents }: SpendExpense, shares: CampaignShare[]) => {
    const answer = await put({ clinic_id: clinicId, expense_id: id, amount_cents, shares }, { showErrorToast: false })
    const expense = answer.data?.data
    if (answer.success && expense) {
      setSaved((others) => ({ ...others, [id]: { expense, before: read } }))
      toast.success(t('saved'))
      onSpendChanged?.()
    } else {
      toast.error(answer.error || t('saveError'))
    }
    // Also when it was refused: somebody else corrected it, and the list has to show how it is now
    void query.refresh()
    return answer.success
  }

  if (expenses.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">{t('empty')}</p>

  return (
    <div className="space-y-4">
      {read.campaigns.length === 0 ? (
        <div className={cn('space-y-3 rounded-lg border p-4 text-sm', NOTE_TONES.info)}>
          <p>{t('noCampaigns')}</p>
          <Button asChild><Link href="/marketing">{t('createCampaign')}</Link></Button>
        </div>
      ) : (
        <p role="status" className="text-sm font-medium">
          {toLink.length > 0
            ? t('toLink', {
              count: toLink.length,
              amount: format(toLink.reduce((sum, expense) => sum + expense.unlinked_cents, 0)),
            })
            : t('allLinked')}
        </p>
      )}
      <ul className="space-y-3">
        {expenses.map((expense) => (
          <CampaignSpendRow
            key={expense.id}
            expense={expense}
            campaigns={read.campaigns}
            onSave={(shares) => save(expense, shares)}
          />
        ))}
      </ul>
    </div>
  )
}
