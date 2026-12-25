'use client'

import type { ReactNode } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  Activity,
  ArrowLeft,
  Calendar,
  CheckCircle,
  Clock,
  DollarSign,
  FileText,
  Mail,
  Phone,
  TrendingUp,
  User,
  type LucideIcon,
} from 'lucide-react'
import { SWRConfig } from 'swr'
import { getShownStatus } from '@/app/treatments/treatment-status'
import { AppLayout } from '@/components/layouts/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DataTable, type Column } from '@/components/ui/DataTable'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { SummaryCards } from '@/components/ui/summary-cards'
import { useSwrApi } from '@/hooks/use-swr-api'
import { useTreatments, type Treatment } from '@/hooks/use-treatments'
import { formatCurrency } from '@/lib/money'
import { useAllowed } from '@/lib/patients/use-allowed'
import { useClinicId, withClinic } from '@/lib/patients/use-clinic-id'
import { usePatientCredit } from '@/lib/patients/use-patient-credit'
import type { Patient } from '@/lib/types'
import { cn, getLocalDateISO } from '@/lib/utils'
import { OwedBadges } from '../components/OwedBadges'
import { PatientCredit } from '../components/PatientCredit'
import { usePatientDate } from '../use-patient-date'

/**
 * The patient is forgotten when the visit ends. With the shared memory, a phone just corrected in the
 * list came back as it was until the answer arrived.
 */
const VISIT_MEMORY = { provider: () => new Map() }

export default function PatientDetailPage() {
  const patientId = String(useParams()?.id ?? '')
  const isAllowed = useAllowed()
  // These stay in the shared memory, where every change that is saved reaches them
  const history = useTreatments({ autoLoad: false, patientId })
  const credit = usePatientCredit(isAllowed('treatments.view') ? patientId : null)

  return (
    <SWRConfig value={VISIT_MEMORY}>
      <PatientRecord patientId={patientId} history={history} credit={credit} />
    </SWRConfig>
  )
}

interface PatientRecordProps {
  patientId: string
  history: History
  credit: ReturnType<typeof usePatientCredit>
}

function PatientRecord({ patientId, history, credit }: PatientRecordProps) {
  const t = useTranslations()
  const endpoint = withClinic(`/api/patients/${patientId}`, useClinicId())
  const { data, error, loading, refresh } = useSwrApi<{ data: Patient }>(endpoint, {
    // The one before could be another patient
    keepPreviousData: false,
    // Or the screen would go back and forth between the error and loading by itself
    shouldRetryOnError: false,
  })
  const isAllowed = useAllowed()

  if (loading) {
    return (
      <AppLayout>
        <div className="flex h-96 items-center justify-center text-muted-foreground">{t('common.loading')}</div>
      </AppLayout>
    )
  }

  const isGone = error === 'patient_not_found'
  if (!data || isGone) {
    return (
      <AppLayout>
        <EmptyState
          role="alert"
          className="h-96"
          icon={<User />}
          title={t(isGone ? 'patients.notFound' : 'patients.load_failed_title')}
          description={t(isGone ? 'patients.errors.not_found' : 'treatments.loadFailedDescription')}
          action={isGone ? <BackButton /> : (
            <Button onClick={() => refresh()}>{t('treatments.retry')}</Button>
          )}
        />
      </AppLayout>
    )
  }

  const patient = data.data

  return (
    <AppLayout>
      <div className="mx-auto max-w-[1600px] space-y-6 p-4 sm:pb-24 lg:p-8 lg:pb-24" data-testid="patient-detail-page">
        <PageHeader
          className="[overflow-wrap:anywhere]"
          title={`${patient.first_name} ${patient.last_name ?? ''}`.trim()}
          description={t('patients.detail_description')}
          actions={<BackButton />}
        />
        <PatientInfo patient={patient} />
        {isAllowed('treatments.view') && (
          <>
            {/* Without the history these would be zeros, as if nothing had been charged */}
            {!history.loadFailed && (
              <HistorySummary treatments={history.treatments} summary={history.summary} loading={history.loading} />
            )}
            <PatientCredit credit={credit} />
            <TreatmentHistory {...history} />
          </>
        )}
      </div>
    </AppLayout>
  )
}

/** Back to the list it was opened from, with its page and its filters. The record may also be opened on its own */
function BackButton() {
  const t = useTranslations('common')
  const router = useRouter()

  const goBack = () => {
    // Only some browsers can tell whether the page before this one was also of the app
    const { navigation } = window as { navigation?: { canGoBack?: boolean } }
    if (navigation?.canGoBack ?? window.history.length > 1) router.back()
    else router.push('/patients')
  }

  return (
    <Button variant="outline" onClick={goBack}>
      <ArrowLeft className="mr-2 h-4 w-4" />
      {t('back')}
    </Button>
  )
}

function PatientInfo({ patient }: { patient: Patient }) {
  const t = useTranslations('patients.fields')
  const formatDay = usePatientDate()
  const hasCreationDate = !Number.isNaN(Date.parse(patient.created_at))

  return (
    <Card className="p-6" data-testid="patient-detail-info">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Info icon={Phone} label={t('phone')}>{patient.phone}</Info>
        <Info icon={Mail} label={t('email')}>{patient.email}</Info>
        <Info icon={User} label={t('created_at')}>
          {hasCreationDate && formatDay(getLocalDateISO(patient.created_at))}
        </Info>
        <Info icon={Calendar} label={t('first_visit_date')}>{formatDay(patient.first_visit_date)}</Info>
      </div>
      {patient.notes && (
        <div className="mt-6 border-t pt-6">
          <Info icon={FileText} label={t('notes')}>{patient.notes}</Info>
        </div>
      )}
    </Card>
  )
}

/** Nothing at all when the clinic does not have it */
function Info({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  if (!children) return null

  return (
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 h-5 w-5 flex-shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">{children}</div>
      </div>
    </div>
  )
}

type History = ReturnType<typeof useTreatments>

/** Same account as the lists: what was refunded is not income, and what was cancelled was not done */
function HistorySummary({ treatments, summary, loading }: Pick<History, 'treatments' | 'summary' | 'loading'>) {
  const t = useTranslations('patients.stats')
  const active = treatments.filter(({ status }) => status !== 'cancelled')
  const services = new Set(active.map(({ service }) => service?.name).filter(Boolean))
  const show = (value: string) => (loading && treatments.length === 0 ? '...' : value)

  return (
    <div data-testid="patient-detail-summary">
      <SummaryCards
        // With the side menu open, four in a row cut the amounts of a small laptop
        className="lg:grid-cols-2 xl:grid-cols-4"
        cards={[
          {
            label: t('total_revenue'),
            value: show(formatCurrency(summary.totalRevenue)),
            icon: DollarSign,
            subtitle: t('completed_treatments', { count: summary.successfulTreatments }),
          },
          {
            label: t('avg_treatment_price'),
            value: show(formatCurrency(Math.round(summary.averagePrice))),
            icon: TrendingUp,
            subtitle: t('per_treatment'),
          },
          {
            label: t('total_treatments'),
            value: show(String(summary.totalTreatments)),
            icon: Activity,
            subtitle: t('different_services', { count: services.size }),
          },
          {
            label: t('completion_rate'),
            value: show(`${Math.round(summary.completionRate)}%`),
            icon: CheckCircle,
            subtitle: t('finished', {
              done: summary.completedTreatments,
              total: summary.totalTreatments,
              cancelled: treatments.length - active.length,
            }),
          },
        ]}
      />
    </div>
  )
}

const STATUS_COLORS = {
  completed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  cancelled: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  refunded: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
} as const

/** Less side space than the shared table, so the state is seen whole next to the side menu */
const CELL = 'lg:px-3'

function TreatmentHistory({ treatments, summary, loading, loadFailed, fetchTreatments }: History) {
  const t = useTranslations()
  const formatDay = usePatientDate()

  // The keys are the ones of the data, which is what the arrows of the table sort by
  const date: Column<Treatment> = {
    key: 'treatment_date',
    label: t('treatments.fields.date'),
    className: CELL,
    render: (value) => <Cell icon={Calendar}>{formatDay(value)}</Cell>,
  }
  const service: Column<Treatment> = {
    key: 'service.name',
    label: t('treatments.fields.service'),
    className: CELL,
    // The longest usual word, so it is not cut in two
    render: (value) => <Cell icon={Activity} className="md:min-w-[110px]">{value || t('common.notAvailable')}</Cell>,
  }
  const minutes: Column<Treatment> = {
    key: 'minutes',
    label: t('fields.duration'),
    className: CELL,
    render: (value) => <Cell icon={Clock} className="whitespace-nowrap">{t('services.minutesCount', { count: Number(value) || 0 })}</Cell>,
  }
  const price: Column<Treatment> = {
    key: 'price_cents',
    label: t('treatments.fields.price'),
    className: CELL,
    render: (value) => <div className="whitespace-nowrap text-right font-semibold">{formatCurrency(value || 0)}</div>,
  }
  const status: Column<Treatment> = {
    key: 'status',
    label: t('treatments.fields.status'),
    className: CELL,
    render: (_value, treatment) => {
      const shown = treatment.is_refunded ? 'refunded' : getShownStatus(treatment.status)
      return (
        <Badge className={cn('whitespace-nowrap', STATUS_COLORS[shown])}>
          {t(`treatments.states.${shown}`)}
        </Badge>
      )
    },
  }

  return (
    <Card className="p-4 sm:p-6" data-testid="patient-treatment-history">
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-lg font-semibold">{t('patients.treatment_history')}</h2>
        <OwedBadges owedCents={summary.pendingBalanceCents} bookedCents={summary.bookedBalanceCents} />
      </div>
      {loadFailed ? (
        <EmptyState
          role="alert"
          icon={<FileText />}
          title={t('treatments.loadFailedTitle')}
          description={t('treatments.loadFailedDescription')}
          action={<Button onClick={() => fetchTreatments()}>{t('treatments.retry')}</Button>}
        />
      ) : (
        // The shared table is never narrower than 700, and a tablet has a little less inside this card
        <div className="[&_table]:min-w-0">
          <DataTable
            columns={[date, service, minutes, price, status]}
            mobileColumns={[date, service, price, status]}
            data={treatments}
            loading={loading && treatments.length === 0}
            showCount
            countLabel={t('treatments.listed', { count: treatments.length })}
            emptyState={{
              icon: Activity,
              title: t('patients.no_treatments_title'),
              description: t('patients.no_treatments_description'),
            }}
          />
        </div>
      )}
    </Card>
  )
}

function Cell({ icon: Icon, className = 'md:min-w-[100px]', children }: {
  icon: LucideIcon
  className?: string
  children: ReactNode
}) {
  return (
    <div className="flex items-center justify-end gap-2 md:justify-start">
      <Icon className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
      <span className={cn('[overflow-wrap:anywhere]', className)}>{children}</span>
    </div>
  )
}
