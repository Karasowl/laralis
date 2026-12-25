'use client'

import { useTranslations } from 'next-intl'
import { AlertTriangle, CheckCircle, Info, type LucideIcon } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { judgeAds, type AdResults, type AdVerdictCase } from '@/lib/calc/ad-verdict'
import { cn } from '@/lib/utils'
import { FitAmount } from '../panel/FitAmount'
import { usePanelCurrency } from '../panel/PanelCurrency'
import { TEXT_TONES, type Tone } from '../panel/tones'

const LOOKS: Record<AdVerdictCase, { tone: Tone; icon: LucideIcon }> = {
  worth_it: { tone: 'good', icon: CheckCircle },
  less_back: { tone: 'warning', icon: AlertTriangle },
  nobody_new: { tone: 'warning', icon: AlertTriangle },
  spend_without_campaigns: { tone: 'warning', icon: AlertTriangle },
  patients_without_spend: { tone: 'neutral', icon: Info },
  no_spend: { tone: 'neutral', icon: Info },
  no_campaigns: { tone: 'neutral', icon: Info },
}

interface AdVerdictCardProps {
  results: AdResults
  /** Days of the period are still to come, and so are their patients. */
  isOpen: boolean
}

/** First thing in the tab: whether the money of the ads came back, in words and in three numbers. */
export function AdVerdictCard({ results, isOpen }: AdVerdictCardProps) {
  const t = useTranslations('dashboard.marketing.verdict')
  const tCommon = useTranslations('common')
  const { format } = usePanelCurrency()

  const verdict = judgeAds(results)
  const { tone, icon: Icon } = LOOKS[verdict.case]
  const back = verdict.backPerPesoCents === null ? tCommon('notAvailable') : format(verdict.backPerPesoCents)
  const amounts = {
    spend: format(results.spendCents),
    paid: format(results.revenueCents),
    patients: results.campaignPatients,
    back,
  }
  const hasNumbers = results.spendCents > 0 || results.campaignPatients > 0
  const numbers = [
    { label: t('spent'), value: amounts.spend },
    {
      label: t('patients'),
      value: String(results.campaignPatients),
      note: results.campaignPatients > 0 && t('paid', { amount: amounts.paid }),
    },
    { label: t('back'), value: back },
  ]

  return (
    <Card data-testid="ad-verdict">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className={cn('flex items-start gap-2 text-lg leading-snug sm:text-xl', TEXT_TONES[tone])}>
          <Icon className="mt-0.5 h-5 w-5 shrink-0 sm:h-6 sm:w-6" aria-hidden="true" />
          {t(`${verdict.case}.title`)}
        </CardTitle>
        <p className="max-w-prose text-sm sm:text-base">{t(`${verdict.case}.text`, amounts)}</p>
      </CardHeader>

      {hasNumbers && (
        <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
          <dl className="grid grid-cols-1 gap-3 rounded-lg bg-muted/30 p-3 sm:grid-cols-3 sm:gap-4 sm:p-4">
            {numbers.map(({ label, value, note }) => (
              <div key={label} className="min-w-0">
                <dt className="mb-1 text-xs text-muted-foreground sm:text-sm">{label}</dt>
                <dd className="break-words text-xl font-bold tabular-nums sm:text-2xl"><FitAmount amount={value} /></dd>
                {note && <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>}
              </div>
            ))}
          </dl>
          <div className="max-w-prose space-y-1 text-xs text-muted-foreground empty:hidden">
            {results.revenueCents > 0 && <p>{t('not_profit')}</p>}
            {verdict.uncountedPatients > 0 && <p>{t('uncounted', { count: verdict.uncountedPatients })}</p>}
            {isOpen && <p>{t('open')}</p>}
          </div>
        </CardContent>
      )}
    </Card>
  )
}
