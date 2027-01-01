'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { FlaskConical, RefreshCw, Settings } from 'lucide-react'
import { toast } from 'sonner'
import { AppLayout } from '@/components/layouts/AppLayout'
import { currentMonthRange } from '@/components/dashboard/panel/panel-period'
import { PanelCurrencyProvider, usePanelCurrency } from '@/components/dashboard/panel/PanelCurrency'
import { NoClinics, PanelDenied, PanelError } from '@/components/dashboard/panel/PanelNotices'
import { TOUCH_BUTTON } from '@/components/dashboard/panel/touch'
import { useBreakEven, useBreakEvenNumbers } from '@/components/dashboard/panel/use-break-even'
import { usePanelAccess } from '@/components/dashboard/panel/use-panel-access'
import { usePanelQuery } from '@/components/dashboard/panel/use-panel-query'
import { revenueAddress, type RevenueAnswer } from '@/components/dashboard/panel/use-period-numbers'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import {
  ContributionAnalysis,
  FinancialBase,
  MonthlyGoalSection,
  ProgressSection,
  SimulationControls,
  simulationFieldId,
} from './components'
import {
  baseScenario,
  evaluateScenario,
  isSameScenario,
  parseScenarioForm,
  scenarioToForm,
  type Scenario,
  type ScenarioField,
  type ScenarioForm,
} from './scenario'

/** Title and buttons, the same in every state so nothing moves when the numbers arrive. */
function EquilibriumFrame({ children, onRefresh, refreshing = false }: {
  children: ReactNode
  /** Missing while there is nothing to refresh. */
  onRefresh?: () => void
  refreshing?: boolean
}) {
  const t = useTranslations('equilibrium')
  const router = useRouter()

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 lg:p-8">
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <>
            <Button variant="outline" size="sm" className={TOUCH_BUTTON} onClick={() => router.push('/time')}>
              <Settings className="mr-2 h-4 w-4" aria-hidden="true" />
              {t('go_to_time_settings')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className={TOUCH_BUTTON}
              onClick={onRefresh}
              disabled={!onRefresh || refreshing}
            >
              <RefreshCw className={cn('mr-2 h-4 w-4', refreshing && 'animate-spin')} aria-hidden="true" />
              {t('refresh')}
            </Button>
          </>
        }
      />
      {children}
    </div>
  )
}

function EquilibriumSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      {[1, 2, 3, 4].map((item) => (
        <Card key={item}>
          <CardHeader className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-8 w-48" />
          </CardHeader>
        </Card>
      ))}
    </div>
  )
}

interface EquilibriumContentProps {
  clinicId: string
  /** Without this permission the screen shows the costs and the goal, and leaves the progress out. */
  canSeeIncome: boolean
  canSeeServices: boolean
  canEditGoal: boolean
}

function EquilibriumContent({ clinicId, canSeeIncome, canSeeServices, canEditGoal }: EquilibriumContentProps) {
  const t = useTranslations('equilibrium')
  const tPanel = useTranslations('dashboardComponents.panel')
  const { format } = usePanelCurrency()
  const month = currentMonthRange()

  const breakEven = useBreakEven(clinicId, month)
  const income = usePanelQuery<RevenueAnswer>(canSeeIncome ? revenueAddress(clinicId, month) : null, { autoRefresh: true })
  const numbers = useBreakEvenNumbers(breakEven.answers, month, income.data)
  const goalCents = numbers?.profitPlan?.revenueCents ?? breakEven.goalCents
  const [refreshing, setRefreshing] = useState(false)

  // Null while the screen shows the real numbers of the clinic
  const [simulation, setSimulation] = useState<Scenario | null>(null)
  const [draft, setDraft] = useState<ScenarioForm | null>(null)
  const [invalid, setInvalid] = useState<ScenarioField[]>([])

  if (!numbers || income.loading || income.failed) {
    const failed = [breakEven, income].filter((query) => query.failed)
    return (
      <EquilibriumFrame>
        {failed.length > 0
          ? <PanelError onRetry={() => failed.forEach((query) => query.retry())} />
          : <EquilibriumSkeleton />}
      </EquilibriumFrame>
    )
  }

  const currentRevenueCents = income.data?.data.total_cents ?? 0
  const base = baseScenario(numbers, goalCents)
  const scenario = simulation ?? base
  const result = evaluateScenario(numbers, currentRevenueCents, scenario)
  const form = draft ?? scenarioToForm(scenario)

  const handleRefresh = async () => {
    setRefreshing(true)
    const arrived = await Promise.all([breakEven.refresh(), income.refresh()])
    setRefreshing(false)
    if (!arrived.every(Boolean)) {
      toast.error(tPanel('loadError'), { description: tPanel('loadErrorHelp') })
    }
  }

  const handleFieldChange = (field: ScenarioField, value: string) => {
    setDraft({ ...form, [field]: value })
    setInvalid((current) => current.filter((item) => item !== field))
  }

  const handleApply = () => {
    const parsed = parseScenarioForm(form, base)
    setInvalid(parsed.invalid)
    if (!parsed.scenario) {
      const field = document.getElementById(simulationFieldId(parsed.invalid[0]))
      field?.focus({ preventScroll: true })
      // On its own the browser leaves it under the fixed header
      field?.scrollIntoView({ block: 'center' })
      return
    }

    const next = isSameScenario(parsed.scenario, base) ? null : parsed.scenario
    const simulated = evaluateScenario(numbers, currentRevenueCents, parsed.scenario)
    setSimulation(next)
    setDraft(null)
    toast.success(t(next ? 'simulation.applied' : 'simulation.restored'), {
      description: simulated.status === 'unreachable'
        ? t('sections.materialsTakeAll')
        : t('simulation.appliedSummary', {
            breakEven: format(simulated.breakEvenRevenueCents),
            target: format(simulated.monthlyTargetCents),
          }),
    })
  }

  const handleReset = () => {
    setSimulation(null)
    setDraft(null)
    setInvalid([])
  }

  return (
    <EquilibriumFrame onRefresh={() => void handleRefresh()} refreshing={refreshing}>
      {simulation && (
        <Alert>
          <FlaskConical className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>{t('simulation.activeTitle')}</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>{t('simulation.activeDescription')}</p>
            <Button variant="outline" size="sm" className={TOUCH_BUTTON} onClick={handleReset}>
              {t('simulation.reset')}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <FinancialBase
        numbers={numbers}
        breakEvenRevenueCents={result.breakEvenRevenueCents}
        variableCostPercentage={scenario.variableCostPercentage}
        status={result.status}
        canSeeServices={canSeeServices}
      />

      {income.data && (
        <ProgressSection
          currentRevenueCents={currentRevenueCents}
          result={result}
          canSeeServices={canSeeServices}
        />
      )}

      <MonthlyGoalSection
        clinicId={clinicId}
        numbers={numbers}
        scenario={scenario}
        result={result}
        goalCents={goalCents}
        onGoalSaved={canEditGoal ? breakEven.setGoalCents : undefined}
        isSimulated={simulation !== null}
      />

      <ContributionAnalysis
        numbers={numbers}
        variableCostPercentage={scenario.variableCostPercentage}
        contributionMargin={result.contributionMargin}
      />

      <SimulationControls
        values={form}
        invalid={invalid}
        numbers={numbers}
        onFieldChange={handleFieldChange}
        onApply={handleApply}
        onReset={handleReset}
      />
    </EquilibriumFrame>
  )
}

export default function EquilibriumPage() {
  const { clinic, loading, failed, noClinics, access } = usePanelAccess()

  return (
    <AppLayout>
      {clinic && !loading && !failed && access.breakEven ? (
        <PanelCurrencyProvider>
          <EquilibriumContent
            key={clinic.id}
            clinicId={clinic.id}
            canSeeIncome={access.reports}
            canSeeServices={access.services}
            canEditGoal={access.editGoal}
          />
        </PanelCurrencyProvider>
      ) : (
        <EquilibriumFrame>
          {failed && <PanelError onRetry={() => window.location.reload()} />}
          {noClinics && <NoClinics />}
          {loading && <EquilibriumSkeleton />}
          {!failed && !noClinics && !loading && <PanelDenied />}
        </EquilibriumFrame>
      )}
    </AppLayout>
  )
}
