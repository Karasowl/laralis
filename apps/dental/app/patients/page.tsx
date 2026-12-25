'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Plus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { KeepPlace } from '@/app/treatments/components/KeepPlace'
import { ListSearch } from '@/app/treatments/components/ListSearch'
import { useLastShown } from '@/app/treatments/components/window-helpers'
import { AppLayout } from '@/components/layouts/AppLayout'
import { Button } from '@/components/ui/button'
import { DataTable } from '@/components/ui/DataTable'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { SmartFilters, type FilterConfig } from '@/components/ui/smart-filters'
import { usePatients, type ListedPatient } from '@/hooks/use-patients'
import { useAllowed } from '@/lib/patients/use-allowed'
import { getLocalDateISO } from '@/lib/utils'
import { LateWindows } from './components/LateWindows'
import { usePatientColumns } from './components/patient-columns'
import type { PatientDialogTarget } from './components/PatientDialog'
import { AGE_RANGES, filterPatients, ORIGINS, readListState, SEXES, usePatientListState, writeListState } from './list-query'
import type { NewPatient } from './patient-form-values'

const PAGE_SIZE = 50

const downloadWindows = () => import('./components/list-windows')

export default function PatientsPage() {
  const t = useTranslations()
  const { patients, loading, loadFailed, fetchPatients, createPatient, updatePatient, deletePatient } = usePatients()
  const [listState, updateList] = usePatientListState()

  const today = getLocalDateISO()
  const found = useMemo(() => filterPatients(patients, listState, today), [patients, listState, today])
  const isFiltered = writeListState('', { ...listState, pageIndex: 0 }) !== ''
  const pageCount = Math.max(1, Math.ceil(found.length / PAGE_SIZE))
  // The address may still point to a page that emptied
  const pageIndex = Math.min(listState.pageIndex, pageCount - 1)
  const rows = useMemo(() => found.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE), [found, pageIndex])

  const listTop = useRef<HTMLDivElement>(null)
  const [dialogTarget, setDialogTarget] = useState<PatientDialogTarget | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ListedPatient | null>(null)
  const [viewId, setViewId] = useState<string | null>(null)
  const viewed = patients.find((patient) => patient.id === viewId) ?? null
  const shownDelete = useLastShown(deleteTarget)
  usePatientFromAddress(!loading && !loadFailed, patients, setViewId)
  const closeWindows = () => {
    setDialogTarget(null)
    setDeleteTarget(null)
    setViewId(null)
  }

  const router = useRouter()
  const isAllowed = useAllowed()
  const openDetails = useCallback((patient: ListedPatient) => setViewId(patient.id), [])
  const openTreatments = useCallback(
    (patient: ListedPatient) => router.push(`/treatments?patient_id=${patient.id}`),
    [router]
  )
  const openEdit = useCallback((patient: ListedPatient) => setDialogTarget({ patient }), [])
  const { columns, mobileColumns } = usePatientColumns({
    onView: openDetails,
    onViewTreatments: isAllowed('treatments.view') ? openTreatments : undefined,
    onEdit: isAllowed('patients.edit') ? openEdit : undefined,
    onDelete: isAllowed('patients.delete') ? setDeleteTarget : undefined,
  })
  const filterConfigs = useFilterConfigs()

  /** Whoever is new has to be seen, or it looks like it was not saved. The filters and the search that would hide them go away */
  const create = async (patient: NewPatient, requestId?: string) => {
    const result = await createPatient(patient, requestId)
    if (!result.saved) return result
    updateList(filterPatients([result.saved], listState, today).length > 0 ? { pageIndex: 0 } : readListState(''))
    return result
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-[1600px] space-y-6 p-4 sm:pb-24 lg:p-8 lg:pb-24" data-testid="patients-page">
        <PageHeader title={t('patients.title')} subtitle={t('patients.subtitle')} />

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <ListSearch
            className="flex-1"
            search={listState.search}
            onSearch={(search) => updateList({ search })}
            placeholder={t('patients.searchHint')}
            label={t('patients.searchBy')}
            total={loading || loadFailed ? undefined : found.length}
            noun={t('patients.listed', { count: found.length })}
          />
          {isAllowed('patients.create') && (
            <Button onClick={() => setDialogTarget({})} className="w-full sm:w-auto">
              <Plus className="mr-2 h-4 w-4" />
              {t('patients.addPatient')}
            </Button>
          )}
        </div>

        <SmartFilters
          filters={filterConfigs}
          values={listState.filters}
          onChange={(filters) => updateList({ filters })}
          className="mb-4"
        />

        {loadFailed ? (
          <EmptyState
            role="alert"
            className="rounded-xl border bg-card shadow-sm"
            icon={<Users />}
            title={t('patients.load_failed_title')}
            description={t('treatments.loadFailedDescription')}
            action={<Button onClick={() => fetchPatients()}>{t('treatments.retry')}</Button>}
          />
        ) : (
          <div ref={listTop} className="scroll-mt-20">
            <DataTable
              columns={columns}
              mobileColumns={mobileColumns}
              data={rows}
              loading={loading}
              serverPagination={{
                pageIndex,
                pageCount,
                totalCount: found.length,
                onPageChange: (next) => {
                  updateList({ pageIndex: next })
                  listTop.current?.scrollIntoView({ block: 'start' })
                },
              }}
              emptyState={{
                icon: Users,
                title: t(isFiltered ? 'patients.no_patients_found' : 'patients.emptyTitle'),
                description: t(isFiltered ? 'patients.no_matches_description' : 'patients.emptyDescription'),
              }}
            />
          </div>
        )}

        <KeepPlace ready={!loading} />

        <LateWindows
          download={downloadWindows}
          isListShown={!loading}
          isAsked={dialogTarget !== null || deleteTarget !== null || viewed !== null}
          onFail={closeWindows}
        >
          {(Windows) => (
            <>
              <Windows.PatientDialog
                target={dialogTarget}
                onClose={() => setDialogTarget(null)}
                patients={patients}
                canCreateCampaigns={isAllowed('campaigns.create')}
                onCreate={create}
                onUpdate={updatePatient}
              />

              <Windows.DetailsWindow patient={viewed} onClose={() => setViewId(null)} />

              <Windows.DeleteDialog
                open={deleteTarget !== null}
                title={t('patients.delete_patient')}
                description={t('patients.delete_description', {
                  name: `${shownDelete?.first_name} ${shownDelete?.last_name ?? ''}`.trim(),
                })}
                onClose={() => setDeleteTarget(null)}
                onDelete={async () => deleteTarget ? deletePatient(deleteTarget.id) : { ok: true }}
              />
            </>
          )}
        </LateWindows>
      </div>
    </AppLayout>
  )
}

function useFilterConfigs(): FilterConfig[] {
  const t = useTranslations()

  return useMemo(() => {
    const originLabels: Record<(typeof ORIGINS)[number], string> = {
      campaign: t('patients.acquisition.campaigns'),
      referral: t('patients.acquisition.referrals'),
      organic: t('patients.acquisition.organic'),
      direct: t('patients.acquisition.came_directly'),
      not_recorded: t('patients.acquisition.not_recorded'),
    }
    const ageLabels: Record<keyof typeof AGE_RANGES, string> = {
      '0-17': t('filters.ageRanges.minors'),
      '18-30': t('filters.ageRanges.young'),
      '31-45': t('filters.ageRanges.adults'),
      '46-60': t('filters.ageRanges.mature'),
      '61+': t('filters.ageRanges.seniors'),
    }
    const toOptions = (labels: Record<string, string>) =>
      Object.entries(labels).map(([value, label]) => ({ value, label }))

    return [
      { key: 'origin', label: t('patients.origin'), type: 'multi-select', options: toOptions(originLabels) },
      {
        key: 'gender',
        label: t('filters.sex'),
        type: 'select',
        options: SEXES.map((value) => ({ value, label: t(`patients.gender.${value}`) })),
      },
      { key: 'age_range', label: t('filters.ageRange'), type: 'select', options: toOptions(ageLabels) },
      { key: 'first_visit_date', label: t('patients.first_visit_on_record'), type: 'date-range' },
      { key: 'has_debt', label: t('patients.only_who_owe'), type: 'boolean' },
    ]
  }, [t])
}

/** The list of treatments links here with the patient to show */
function usePatientFromAddress(isReady: boolean, patients: ListedPatient[], open: (id: string) => void) {
  const t = useTranslations()
  const viewId = useSearchParams()?.get('view_id')

  useEffect(() => {
    if (!isReady || !viewId) return
    if (patients.some((patient) => patient.id === viewId)) open(viewId)
    else toast.error(t('patients.errors.not_found'))

    // Once shown it leaves the address, or reloading would show it again
    const params = new URLSearchParams(window.location.search)
    params.delete('view_id')
    const query = params.toString()
    window.history.replaceState(null, '', query ? `?${query}` : window.location.pathname)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, viewId])
}
