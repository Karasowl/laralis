'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { DollarSign, Target, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { visitValueCents } from '@/lib/calc/visit-value'
import { cn } from '@/lib/utils'
import type { BreakEvenNumbers } from './panel/break-even'
import { FitAmount } from './panel/FitAmount'
import { FormulaHelp, HelpTip, type FormulaHelpData } from './panel/HelpTip'
import { usePanelCurrency } from './panel/PanelCurrency'
import { comparePatientPace, perDayText, planPatients } from './panel/monthly-goal'

interface BusinessMetricsGridProps {
  costs: BreakEvenNumbers
  averageTicketCents: number
  billedRevenueCents?: number
  completedTreatments: number
  /** Prices of the catalog, for the periods with few treatments. */
  servicePricesCents: number[]
  currentRevenueCents: number
  /** The period ended before today, so nobody else can come in it. */
  isFinished: boolean
  /** The period begins after today, so there is no pace to show. */
  isUpcoming?: boolean
  /** The period is the month of the calendar that goes by. */
  isMonth?: boolean
  /** Each day that each patient came. Missing when the person may not see the patients. */
  visits?: number
  patientsPerDay: number
  newPatientsPerDay: number
  /** Missing when the person may not see the patients. */
  newPatients?: number
}

const TONES = {
  primary: { icon: 'bg-primary/10 text-primary dark:bg-primary/20', glow: 'bg-primary/10' },
  neutral: { icon: 'bg-muted text-foreground', glow: 'bg-secondary/10' },
  info: { icon: 'bg-sky-100 text-sky-700 dark:bg-sky-950/30 dark:text-sky-400', glow: 'bg-sky-500/10' },
}

function BusinessMetric({ tone, icon: Icon, label, help, value, note }: {
  tone: keyof typeof TONES
  icon: LucideIcon
  label: string
  help: FormulaHelpData
  value: string
  note?: ReactNode
}) {
  const styles = TONES[tone]

  return (
    <Card className="relative overflow-hidden transition-all duration-200 hover:shadow-lg hover:scale-[1.01]">
      <div className={cn('absolute right-0 top-0 h-24 w-24 rounded-full blur-2xl', styles.glow)} aria-hidden="true" />
      <CardContent className="relative p-4 sm:p-6">
        <div className={cn('mb-4 flex h-10 w-10 items-center justify-center rounded-lg', styles.icon)}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-1.5 sm:justify-start sm:gap-1">
            <h3 className="text-[11px] uppercase tracking-wide text-muted-foreground sm:text-xs">{label}</h3>
            <HelpTip label={label}>
              <FormulaHelp {...help} />
            </HelpTip>
          </div>
          <p className="break-words text-lg font-bold tabular-nums sm:text-xl lg:text-2xl">
            <FitAmount amount={value} />
          </p>
          {note && <p className="text-[11px] text-muted-foreground sm:text-xs">{note}</p>}
        </div>
      </CardContent>
    </Card>
  )
}

export function BusinessMetricsGrid({
  costs,
  averageTicketCents,
  billedRevenueCents,
  completedTreatments,
  servicePricesCents,
  currentRevenueCents,
  isFinished,
  isUpcoming = false,
  isMonth = false,
  visits,
  patientsPerDay,
  newPatientsPerDay,
  newPatients,
}: BusinessMetricsGridProps) {
  const t = useTranslations('dashboardComponents.businessMetrics')
  const tCommon = useTranslations('common')
  const tEquilibrium = useTranslations('equilibrium.sections')
  const tPanel = useTranslations('dashboardComponents.panel')
  const { format } = usePanelCurrency()
  const { status, breakEvenCents, workDays, workedDays, remainingWorkDays } = costs

  const visitCents = visitValueCents(billedRevenueCents, visits)
  // A finished period has no visits left to ask for. What it was missing is in the card of the costs
  const plan = status !== 'ready' || isFinished ? null : planPatients({
    breakEvenCents,
    currentRevenueCents,
    averageTicketCents: visitCents ?? averageTicketCents,
    completedTreatments,
    servicePricesCents,
    workDays,
    remainingWorkDays,
    finished: false,
  })
  // The price of a treatment stands in for the visit when the visits are not known
  const source = plan?.ticketSource === 'treatments' && visitCents !== null ? 'visits' : plan?.ticketSource ?? 'visits'

  // How the month is going is said once, by the goal. Here only what happened
  const pace = comparePatientPace({ visits, workedDays })
  // The explanation always gives the number on the card, over the whole period or per day worked
  const perWorkedDay = pace.perWorkedDay === null ? undefined : perDayText(pace.perWorkedDay)
  const isPerWorkedDay = perWorkedDay === perDayText(patientsPerDay)

  const neededNote = plan === null
    ? status === 'unreachable' ? tEquilibrium('unreachable') : t('needsFixedCosts')
    : plan.isCovered
      ? t('breakEvenCovered')
      : source === 'services' || source === 'assumed'
        ? t(`ticketFrom.${source}`, { amount: format(plan.ticketCents) })
        : t(isMonth ? 'toReachBreakEven' : 'toReachBreakEvenInPeriod')

  return (
    <div className={cn('grid gap-3 sm:gap-4 md:gap-6', isFinished ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 xl:grid-cols-4')}>
      <BusinessMetric
        tone="primary"
        icon={DollarSign}
        label={t('avgTicket')}
        help={{
          formula: t('tooltips.avgTicket.formula'),
          values: billedRevenueCents === undefined ? undefined : [
            { label: t('tooltips.avgTicket.labels.billed'), amount: billedRevenueCents },
            { label: t('tooltips.avgTicket.labels.treatments'), amount: completedTreatments, isCount: true },
          ],
          explanation: t('tooltips.avgTicket.explanation'),
        }}
        value={format(averageTicketCents)}
      />
      {!isFinished && (
        <BusinessMetric
          tone="neutral"
          icon={Target}
          label={t('patientsNeeded')}
          help={{
            formula: t('tooltips.patientsNeeded.formula'),
            values: plan === null ? undefined : [
              { label: t('tooltips.patientsNeeded.labels.breakEven'), amount: breakEvenCents },
              { label: t('tooltips.patientsNeeded.labels.pending'), amount: plan.pendingCents },
              { label: t('tooltips.patientsNeeded.labels.workDays'), amount: plan.days, isCount: true },
              { label: t(`tooltips.patientsNeeded.ticketFrom.${source}`), amount: plan.ticketCents },
            ],
            explanation: t(`tooltips.patientsNeeded.whyFrom.${source}`),
          }}
          value={plan === null ? tCommon('notAvailable') : plan.perDay === 0 ? '0' : perDayText(plan.perDay)}
          note={neededNote}
        />
      )}
      <BusinessMetric
        tone="info"
        icon={Users}
        label={t('currentPatients')}
        help={{
          formula: t(isPerWorkedDay ? 'tooltips.currentPatients.formulaWorked' : 'tooltips.currentPatients.formula'),
          values: visits === undefined ? undefined : [
            { label: t('tooltips.currentPatients.labels.visits'), amount: visits, isCount: true },
            ...(isPerWorkedDay ? [] : [
              { label: t('tooltips.currentPatients.labels.workDays'), amount: workDays, isCount: true },
            ]),
            { label: t('tooltips.currentPatients.labels.workedDays'), amount: pace.workedDays, isCount: true },
          ],
          explanation: t('tooltips.currentPatients.explanation'),
        }}
        value={perDayText(patientsPerDay)}
        note={isUpcoming
          ? tPanel('periodUpcoming')
          : perWorkedDay && !isPerWorkedDay && t('perWorkedDay', { value: perWorkedDay })}
      />
      <BusinessMetric
        tone="info"
        icon={UserPlus}
        label={t('newPatients')}
        help={{
          formula: t(isPerWorkedDay ? 'tooltips.newPatients.formulaWorked' : 'tooltips.newPatients.formula'),
          explanation: t('tooltips.newPatients.explanation'),
        }}
        value={perDayText(newPatientsPerDay)}
        note={newPatients !== undefined && t('newPatientsTotal', { count: newPatients })}
      />
    </div>
  )
}
