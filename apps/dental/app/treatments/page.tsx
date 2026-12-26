'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { FileText, Plus, Wallet } from 'lucide-react'
import { OutsideWorkDialog } from '@/components/expenses/OutsideWorkDialog'
import { AppLayout } from '@/components/layouts/AppLayout'
import { Button } from '@/components/ui/button'
import { DataTable } from '@/components/ui/DataTable'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { RefundDialog } from '@/components/ui/RefundDialog'
import { SmartFilters, type FilterConfig } from '@/components/ui/smart-filters'
import { getPaidCents } from '@/app/api/treatments/treatment-row'
import { useOutsideQuestion } from '@/hooks/use-outside-work'
import { useTreatments, type Charge, type Treatment } from '@/hooks/use-treatments'
import { isCalendarDate } from '@/lib/calendar/clinic-time'
import { formatDate } from '@/lib/format'
import { formatCurrency } from '@/lib/money'
import { useAllowed } from '@/lib/patients/use-allowed'
import { toPatientOptions } from '@/lib/patients/patient-options'
import { useClinicId } from '@/lib/patients/use-clinic-id'
import { cn, getLocalDateISO } from '@/lib/utils'
import { withMoneyOfNow } from './change-questions'
import { ChangeWindows } from './components/ChangeWindows'
import { DeleteDialog } from './components/DeleteDialog'
import { KeepPlace } from './components/KeepPlace'
import { PatientBanner, TreatmentTabs, UnclosedGuide } from './components/ListControls'
import { ListSearch } from './components/ListSearch'
import { PaymentDialog } from './components/PaymentDialog'
import { isUnclosed, useTreatmentColumns } from './components/treatment-columns'
import { TreatmentDialog, type TreatmentDialogTarget } from './components/TreatmentDialog'
import { TreatmentSummary } from './components/TreatmentSummary'
import { useDialogFromAddress } from './components/use-dialog-from-address'
import { useStatusChange } from './components/use-status-change'
import { useLastShown } from './components/window-helpers'
import { isInList, readListState, toServerQuery, useTreatmentListState, writeListState } from './list-query'
import type { NewTreatment, TreatmentChanges } from './treatment-form-values'

const PAGE_SIZE = 50

/** Which one it is, for a window that covers the list and does something that cannot be undone */
function nameTreatment(treatment: Treatment | null, locale: string): string {
  const { patient, service, treatment_date: day } = treatment ?? {}
  return [
    patient && `${patient.first_name} ${patient.last_name ?? ''}`.trim(),
    service?.name,
    isCalendarDate(day) && formatDate(day, locale === 'es' ? 'es' : 'en'),
  ].filter(Boolean).join(', ')
}

export default function TreatmentsPage() {
  const t = useTranslations()
  const locale = useLocale()
  const clinicId = useClinicId()
  const searchParams = useSearchParams()
  const patientFilter = searchParams?.get('patient_id') || searchParams?.get('patient') || ''
  const [listState, updateList] = useTreatmentListState()
  const { filters, pageIndex } = listState

  const {
    treatments,
    loading,
    loadFailed,
    fetchTreatments,
    patients,
    services,
    loadingOptions,
    readingPatients,
    optionsFailed,
    loadRelatedData,
    summary,
    filteredSummary,
    pagination,
    paginationReady,
    createTreatment,
    updateTreatment,
    deleteTreatment,
    registerPayment,
    refundTreatment,
  } = useTreatments({
    patientId: patientFilter || undefined,
    listQuery: toServerQuery(listState, { pageSize: PAGE_SIZE, today: getLocalDateISO() }),
  })

  // The previous rows stay on screen while the next ones arrive
  const isRefreshing = loading && paginationReady
  const listTop = useRef<HTMLDivElement>(null)

  // Another page has the same totals. Other filters have others, and the old ones would pass for them
  const totalsOf = JSON.stringify([patientFilter, filters, listState.type, listState.search])
  const [shownTotals, setShownTotals] = useState(totalsOf)
  if (!loading && !loadFailed && shownTotals !== totalsOf) setShownTotals(totalsOf)

  // The rows also bring the name, for when the patients could not be read or do not have a new one yet
  const filteredPatient = patients.find(({ id }) => id === patientFilter)
    ?? treatments.find((row) => row.patient?.id === patientFilter)?.patient
  // Until everything is here, not finding it says nothing
  const isNotHere = !filteredPatient && !loading && !loadingOptions && !readingPatients && !optionsFailed
  const hasFilters = writeListState('', { ...listState, pageIndex: 0 }) !== ''
  const isFiltered = patientFilter !== '' || hasFilters

  // Deleting the last row of the last page leaves the person in a page that no longer exists
  useEffect(() => {
    if (paginationReady && !loading && !loadFailed && pageIndex >= pagination.pageCount) {
      updateList({ pageIndex: Math.max(0, pagination.pageCount - 1) })
    }
  }, [loadFailed, loading, pageIndex, pagination.pageCount, paginationReady, updateList])

  const [dialogTarget, setDialogTarget] = useState<TreatmentDialogTarget | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Treatment | null>(null)
  const [refundTarget, setRefundTarget] = useState<Treatment | null>(null)
  const [paymentTarget, setPaymentTarget] = useState<Treatment | null>(null)
  const shownDelete = useLastShown(deleteTarget)
  // From the list, so a payment made in another tab shows up in the window
  const inList = (target: Treatment | null) => treatments.find(({ id }) => id === target?.id) ?? target
  const shownRefund = inList(useLastShown(refundTarget))
  const refundCents = shownRefund ? getPaidCents(shownRefund) : 0

  const isAllowed = useAllowed()
  const canEdit = isAllowed('treatments.edit')
  const canCharge = isAllowed('treatments.mark_paid')
  const openEdit = useCallback((treatment: Treatment) => setDialogTarget({ kind: 'edit', treatment }), [])
  const outside = useOutsideQuestion(clinicId, isAllowed('expenses.view') && isAllowed('expenses.create'))
  /** Once it is done, or done with another service, somebody else may have to be paid */
  const update = async (id: string, changes: TreatmentChanges) => {
    const before = treatments.find((treatment) => treatment.id === id)
    const result = await updateTreatment(id, changes)
    const { saved } = result
    if (saved?.status === 'completed' && (before?.status !== 'completed' || before.service_id !== saved.service_id)) {
      void outside.ask([id])
    }
    return result
  }
  const { changeStatus, asking, answer, stopAsking } = useStatusChange({ treatments, canCharge, onUpdate: update })
  const hasWindow = [dialogTarget, deleteTarget, refundTarget, paymentTarget, asking, outside.items].some((target) => target !== null)
  useDialogFromAddress(clinicId, setDialogTarget, hasWindow)
  /** What is new has to be seen, or it looks like it was not saved. The filters and the search that would hide it go away */
  const create = async (treatment: NewTreatment) => {
    const result = await createTreatment(treatment)
    const { saved, savedIds } = result
    if (treatment.status === 'completed') void outside.ask(savedIds ?? [])
    if (!saved) return result

    const patient = patients.find(({ id }) => id === saved.patient_id)
    const service = services.find(({ id }) => id === saved.service_id)
    const options = { today: getLocalDateISO(), patientId: patientFilter || undefined }
    if (isInList({ ...saved, patient, service }, listState, options)) updateList({ pageIndex: 0 })
    else window.history.replaceState(null, '', window.location.pathname)
    return result
  }
  const charge = async (id: string, amounts: Charge) => {
    const result = await registerPayment(id, amounts)
    const { current } = result
    if (current) setPaymentTarget((target) => target && withMoneyOfNow(target, current))
    return result
  }
  const refund = async (reason: string) => {
    if (!refundTarget) return true
    const { ok, isFinal, current } = await refundTreatment(refundTarget.id, reason, refundCents)
    if (current) setRefundTarget((target) => target && withMoneyOfNow(target, current))
    return ok || isFinal === true
  }
  /** Every one of the clinic, as the card counts them, whatever was chosen before */
  const showUnclosed = () => {
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const { filters: none, type, search } = readListState('')
    const dates = { from: '', to: getLocalDateISO(yesterday) }
    updateList({ filters: { ...none, status: ['pending'], treatment_date: dates }, type, search })
  }
  const isClosing = canEdit && filters.status.join() === 'pending' && treatments.some(isUnclosed)
  const { columns, mobileColumns } = useTreatmentColumns({
    onEdit: canEdit ? openEdit : undefined,
    onStatusChange: canEdit ? changeStatus : undefined,
    onPay: canCharge ? setPaymentTarget : undefined,
    onRefund: canCharge ? setRefundTarget : undefined,
    onDelete: isAllowed('treatments.delete') ? setDeleteTarget : undefined,
  })

  const filterConfigs = useMemo<FilterConfig[]>(() => [
    { key: 'treatment_date', label: t('treatments.fields.date'), type: 'date-range' },
    {
      key: 'status',
      label: t('treatments.fields.status'),
      type: 'multi-select',
      options: ['pending', 'completed', 'cancelled'].map((value) => ({ value, label: t(`treatments.states.${value}`) })),
    },
    {
      key: 'service_id',
      label: t('treatments.fields.service'),
      type: 'multi-select',
      options: services.map((service) => ({ value: service.id, label: service.name })),
    },
    {
      key: 'patient_id',
      label: t('treatments.filters.patient'),
      type: 'multi-select',
      options: toPatientOptions(patients).sort((a, b) => a.label.localeCompare(b.label, 'es')),
    },
    // The filter writes the $ sign only when it has a multiplier. It holds pesos, and `toServerQuery` turns them into cents
    { key: 'price_cents', label: t('treatments.fields.price'), type: 'number-range', multiplier: 1 },
    { key: 'has_balance', label: t('treatments.filters.hasBalance'), type: 'boolean' },
  ], [t, services, patients])

  return (
    <AppLayout>
      <div className="container mx-auto max-w-7xl space-y-6 p-4 sm:p-6 sm:pb-24" data-testid="treatments-page">
        <PageHeader
          title={t('treatments.title')}
          subtitle={t('treatments.subtitle')}
          actions={isAllowed('treatments.create') && (
            <Button
              onClick={() => setDialogTarget({ kind: 'create', values: { patient_id: patientFilter } })}
              className="whitespace-nowrap"
            >
              <Plus className="mr-2 h-4 w-4" />
              <span className="hidden sm:inline">{t('treatments.addTreatment')}</span>
              <span className="sm:hidden">{t('common.add')}</span>
            </Button>
          )}
        />

        <TreatmentTabs type={listState.type} onTypeChange={(type) => updateList({ type })} />

        {/* Always, or what one patient paid would read as the income of the whole clinic */}
        {patientFilter !== '' && (
          <PatientBanner
            patient={filteredPatient}
            isNotHere={isNotHere}
            count={paginationReady && !loadFailed ? pagination.total : undefined}
          />
        )}

        {!loadFailed && (
          <TreatmentSummary
            filtered={isAllowed('financial_reports.view') ? filteredSummary : undefined}
            overall={summary}
            type={listState.type}
            dates={filters.treatment_date}
            hasFilters={hasFilters}
            loading={!paginationReady || (loading && shownTotals !== totalsOf)}
            onShowUnclosed={showUnclosed}
          />
        )}

        <SmartFilters
          filters={filterConfigs}
          values={filters}
          onChange={(values) => updateList({ filters: values })}
          className="mb-4"
        />

        {(summary.treatmentsWithBalance > 0 || filters.has_balance) && (
          <div className="mb-4 flex justify-end">
            <Button
              type="button"
              variant={filters.has_balance ? 'default' : 'outline'}
              aria-pressed={filters.has_balance === true}
              onClick={() => updateList({
                filters: { ...filters, has_balance: !filters.has_balance },
                // The ones it counts are done, and the tab of the appointments does not have them
                ...(!filters.has_balance && listState.type === 'appointments' && { type: 'all' as const }),
              })}
            >
              <Wallet className="mr-2 h-4 w-4" />
              {/* In its own element, or the page translated by the browser would keep the count of before */}
              <span>{t('treatments.payment.whoOwes', { count: summary.treatmentsWithBalance })}</span>
            </Button>
          </div>
        )}

        <ListSearch
          search={listState.search}
          onSearch={(search) => updateList({ search })}
          placeholder={t('treatments.searchHint')}
          label={t('treatments.searchBy')}
          total={paginationReady && !loadFailed ? pagination.total : undefined}
          noun={t('treatments.listed', { count: pagination.total })}
        />

        {isClosing && !loadFailed && <UnclosedGuide />}

        {/* Only on the screens that have that column, and when it says something */}
        {!loadFailed && treatments.some(({ status }) => status === 'completed') && (
          <p className="hidden text-xs text-muted-foreground xl:block">{t('treatments.calculatedProfitHelp')}</p>
        )}

        {loadFailed ? (
          <EmptyState
            role="alert"
            className="rounded-xl border bg-card shadow-sm"
            icon={<FileText />}
            title={t('treatments.loadFailedTitle')}
            description={t('treatments.loadFailedDescription')}
            action={<Button onClick={() => fetchTreatments()}>{t('treatments.retry')}</Button>}
          />
        ) : (
          <div
            ref={listTop}
            aria-busy={isRefreshing}
            className={cn('scroll-mt-20 transition-opacity', isRefreshing && 'opacity-60')}
          >
            <DataTable
              columns={columns}
              mobileColumns={mobileColumns}
              data={treatments}
              loading={!paginationReady}
              serverPagination={{
                pageIndex,
                pageCount: pagination.pageCount,
                totalCount: pagination.total,
                onPageChange: (next) => {
                  updateList({ pageIndex: next })
                  listTop.current?.scrollIntoView({ block: 'start' })
                },
              }}
              emptyState={{
                icon: FileText,
                title: t(isFiltered ? 'treatments.noMatchesTitle' : 'treatments.emptyTitle'),
                description: t(isFiltered ? 'treatments.noMatchesDescription' : 'treatments.emptyListDescription'),
              }}
            />
          </div>
        )}

        <KeepPlace ready={paginationReady} />

        <TreatmentDialog
          target={dialogTarget}
          onClose={() => setDialogTarget(null)}
          clinicId={clinicId}
          patients={patients}
          services={services}
          loadingOptions={loadingOptions}
          optionsFailed={optionsFailed}
          loadRelatedData={loadRelatedData}
          isAllowed={isAllowed}
          onCreate={create}
          onUpdate={update}
        />

        <DeleteDialog
          open={deleteTarget !== null}
          title={t('treatments.deleteTreatment')}
          description={`${nameTreatment(shownDelete, locale)}. ${t('treatments.deleteDescription')}`}
          onClose={() => setDeleteTarget(null)}
          onDelete={async () => deleteTarget ? deleteTreatment(deleteTarget.id) : { ok: true }}
        />

        <RefundDialog
          open={refundTarget !== null}
          onOpenChange={(open) => !open && setRefundTarget(null)}
          title={t('treatments.refund.title')}
          description={[
            `${nameTreatment(shownRefund, locale)}.`,
            t('treatments.refund.returned', { amount: formatCurrency(refundCents) }),
            t('treatments.refund.confirmDescription'),
          ].join(' ')}
          onConfirm={refund}
        />

        <PaymentDialog
          open={paymentTarget !== null}
          onOpenChange={(open) => !open && setPaymentTarget(null)}
          treatment={inList(paymentTarget)}
          onSubmit={charge}
        />

        <ChangeWindows
          asking={asking}
          onClose={stopAsking}
          onAnswer={answer}
        />

        <OutsideWorkDialog clinicId={clinicId} items={outside.items} isQuestion onClose={outside.close} />
      </div>
    </AppLayout>
  )
}
