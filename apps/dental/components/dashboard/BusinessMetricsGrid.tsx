'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { DollarSign, Target, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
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
  /** The period ended before today. */
  isFinished: boolean
  /** The period begins after today, so there is no pace to judge. */
  isUpcoming?: boolean
  /** Different patients with a completed treatment. Missing when the person may not see them. */
  patientsSeen?: number
  patientsPerDay: number
  newPatientsPerDay: number
}

type Tone = 'primary' | 'neutral' | 'success' | 'warning' | 'info'

const TONES: Record<Tone, { icon: string; glow: string; border?: string; text: string }> = {
  primary: { icon: 'bg-primary/10 text-primary dark:bg-primary/20', glow: 'bg-primary/10', text: 'text-muted-foreground' },
  neutral: { icon: 'bg-muted text-foreground', glow: 'bg-secondary/10', text: 'text-muted-foreground' },
  success: {
    icon: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400',
    glow: 'bg-emerald-500/10',
    border: 'border-2 border-emerald-200 dark:border-emerald-900',
    text: 'font-medium text-emerald-700 dark:text-emerald-400',
  },
  warning: {
    icon: 'bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400',
    glow: 'bg-amber-500/10',
    border: 'border-2 border-amber-200 dark:border-amber-900',
    text: 'font-medium text-amber-700 dark:text-amber-400',
  },
  info: {
    icon: 'bg-sky-100 text-sky-700 dark:bg-sky-950/30 dark:text-sky-400',
    glow: 'bg-sky-500/10',
    text: 'text-muted-foreground',
  },
}

function BusinessMetric({ tone, icon: Icon, badge, label, help, value, perDay, note }: {
  tone: Tone
  icon: LucideIcon
  badge?: string
  label: string
  help: FormulaHelpData
  value: string
  perDay?: string
  note: ReactNode
}) {
  const styles = TONES[tone]

  return (
    <Card className={cn('relative overflow-hidden transition-all duration-200 hover:shadow-lg hover:scale-[1.01]', styles.border)}>
      <div className={cn('absolute right-0 top-0 h-24 w-24 rounded-full blur-2xl', styles.glow)} aria-hidden="true" />
      <CardContent className="relative p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', styles.icon)}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          {badge && <Badge variant="outline" className={cn('tabular-nums', styles.text)}>{badge}</Badge>}
        </div>
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-1.5 sm:justify-start sm:gap-1">
            <h3 className="text-[11px] uppercase tracking-wide text-muted-foreground sm:text-xs">{label}</h3>
            <HelpTip label={label}>
              <FormulaHelp {...help} />
            </HelpTip>
          </div>
          <p className="break-words text-lg font-bold tabular-nums sm:text-xl lg:text-2xl">
            <FitAmount amount={value}>
              {perDay && <span className="ml-1 text-xs font-normal text-muted-foreground sm:text-sm">/{perDay}</span>}
            </FitAmount>
          </p>
          <p className={cn('text-[11px] sm:text-xs', styles.text)}>{note}</p>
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
  patientsSeen,
  patientsPerDay,
  newPatientsPerDay,
}: BusinessMetricsGridProps) {
  const t = useTranslations('dashboardComponents.businessMetrics')
  const tCommon = useTranslations('common')
  const tEquilibrium = useTranslations('equilibrium.sections')
  const tPanel = useTranslations('dashboardComponents.panel')
  const { format } = usePanelCurrency()
  const { status, breakEvenCents, workDays, workedDays, remainingWorkDays } = costs

  const plan = status !== 'ready' ? null : planPatients({
    breakEvenCents,
    currentRevenueCents,
    averageTicketCents,
    completedTreatments,
    servicePricesCents,
    workDays,
    remainingWorkDays,
    finished: isFinished,
  })
  const pace = comparePatientPace({
    patientsSeen,
    workedDays,
    neededPerDay: isUpcoming ? undefined : plan?.perDay,
    isCovered: plan?.isCovered,
  })
  // The explanation always gives the number on the card, over the whole period or per day worked
  const perWorkedDay = pace.perWorkedDay === null ? undefined : perDayText(pace.perWorkedDay)
  const isPerWorkedDay = perWorkedDay === perDayText(patientsPerDay)

  const neededNote = plan === null
    ? status === 'unreachable' ? tEquilibrium('unreachable') : t('needsFixedCosts')
    : plan.isCovered
      ? t('breakEvenCovered')
      : plan.ticketSource === 'treatments'
        ? isFinished ? t('toCoverPeriod') : t('toReachBreakEven')
        : t(`ticketFrom.${plan.ticketSource}`, { amount: format(plan.ticketCents) })

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:gap-6 xl:grid-cols-4">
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
        note={t('perTreatment')}
      />
      <BusinessMetric
        tone="neutral"
        icon={Target}
        label={t('patientsNeeded')}
        help={{
          formula: isFinished ? t('tooltips.patientsNeeded.formulaFinished') : t('tooltips.patientsNeeded.formula'),
          values: plan === null ? undefined : [
            { label: t('tooltips.patientsNeeded.labels.breakEven'), amount: breakEvenCents },
            ...(isFinished ? [] : [{ label: t('tooltips.patientsNeeded.labels.pending'), amount: plan.pendingCents }]),
            { label: t('tooltips.patientsNeeded.labels.workDays'), amount: plan.days, isCount: true },
            { label: t(`tooltips.patientsNeeded.ticketFrom.${plan.ticketSource}`), amount: plan.ticketCents },
          ],
          explanation: !plan || plan.ticketSource === 'treatments'
            ? t('tooltips.patientsNeeded.explanation')
            : t(`tooltips.patientsNeeded.whyFrom.${plan.ticketSource}`),
        }}
        value={plan === null ? tCommon('notAvailable') : plan.perDay === 0 ? '0' : perDayText(plan.perDay)}
        perDay={plan === null ? undefined : t('workDay')}
        note={neededNote}
      />
      <BusinessMetric
        tone={pace.status === 'behind' ? 'warning' : pace.status === 'ontrack' ? 'success' : 'info'}
        icon={Users}
        badge={pace.differencePercent ? `${pace.differencePercent > 0 ? '+' : ''}${pace.differencePercent}%` : undefined}
        label={t('currentPatients')}
        help={{
          formula: t(isPerWorkedDay ? 'tooltips.currentPatients.formulaWorked' : 'tooltips.currentPatients.formula'),
          values: patientsSeen === undefined ? undefined : [
            { label: t('tooltips.currentPatients.labels.seen'), amount: patientsSeen, isCount: true },
            ...(isPerWorkedDay ? [] : [
              { label: t('tooltips.currentPatients.labels.workDays'), amount: workDays, isCount: true },
            ]),
            { label: t('tooltips.currentPatients.labels.workedDays'), amount: pace.workedDays, isCount: true },
          ],
          explanation: t('tooltips.currentPatients.explanation'),
        }}
        value={perDayText(patientsPerDay)}
        perDay={t('day')}
        note={isUpcoming ? tPanel('periodUpcoming') : (
          <>
            {perWorkedDay && !isPerWorkedDay && <span>{t('perWorkedDay', { value: perWorkedDay })}</span>}
            {pace.status === 'ontrack' && <span className="block">{t('onTrack')}</span>}
            {pace.status === 'behind' && (
              <span className="block">{t('belowTarget', { diff: perDayText(-pace.difference) })}</span>
            )}
          </>
        )}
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
        perDay={t('day')}
        note={t('newPatientsAcquired')}
      />
    </div>
  )
}
