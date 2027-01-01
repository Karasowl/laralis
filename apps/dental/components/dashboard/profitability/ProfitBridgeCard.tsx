'use client'

import { useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import { bridgeToRealProfit } from '@/lib/calc/profit'
import { cn } from '@/lib/utils'
import { usePanelCurrency } from '../panel/PanelCurrency'

interface ProfitBridgeCardProps {
  treatmentsProfitCents: number
  profit: ProfitAnalysisData
}

/** The profit of the treatments and the real one are two numbers of the same clinic. This is the way from one to the other. */
export function ProfitBridgeCard({ treatmentsProfitCents, profit }: ProfitBridgeCardProps) {
  const t = useTranslations('dashboardComponents.profitBridge')
  const { format } = usePanelCurrency()

  const expenses = profit.costs.expenses_cents
  const missingOutside = profit.outside_work.missing_cents
  const estimated = missingOutside > 0 || (profit.open_appointments?.count ?? 0) > 0
  const bridge = bridgeToRealProfit({
    treatmentsProfitCents,
    billedCents: profit.billed_revenue_cents,
    collectedCents: profit.revenue_cents,
    owedCents: profit.accounts_receivable_cents,
    spentCents: expenses + missingOutside,
  })
  if (bridge.real_profit_cents === bridge.treatments_profit_cents) return null

  const isUnregistered = bridge.unregistered_cents > 0
  const amounts = {
    calculated: format(bridge.calculated_costs_cents),
    spent: missingOutside > 0
      ? t('spentWithOutside', { registered: format(expenses), outside: format(missingOutside) })
      : format(expenses),
  }
  const steps = [
    { key: 'treatments', cents: bridge.treatments_profit_cents, note: t('treatmentsNote', amounts) },
    {
      key: isUnregistered ? 'unregistered' : 'otherExpenses',
      cents: bridge.unregistered_cents,
      note: t(isUnregistered ? 'unregisteredNote' : 'otherExpensesNote', amounts),
    },
    { key: 'receivable', cents: -bridge.receivable_cents, note: t('receivableNote') },
    { key: 'unrecordedPayment', cents: -bridge.unrecorded_payment_cents, note: t('unrecordedPaymentNote') },
  ].filter((step) => step.cents !== 0 || step.key === 'treatments')

  return (
    <Card>
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
        <CardTitle className="text-base sm:text-lg">{t(estimated ? 'estimatedTitle' : 'title', { real: format(bridge.real_profit_cents) })}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
        <dl className="divide-y text-sm">
          {[...steps, { key: 'real', cents: bridge.real_profit_cents, note: t('realNote') }].map((step, index) => (
            <div key={step.key} className={cn('flex flex-wrap justify-between gap-x-4 gap-y-1 py-3', step.key === 'real' && 'font-semibold')}>
              <dt className="min-w-0 flex-1 basis-48">
                {t(estimated && step.key === 'real' ? 'estimated' : step.key)}
                <span className="block text-xs font-normal text-muted-foreground">{step.note}</span>
              </dt>
              <dd className="ml-auto tabular-nums">
                {index > 0 && step.key !== 'real' && step.cents > 0 && '+'}{format(step.cents)}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}
