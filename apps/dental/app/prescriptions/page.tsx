'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { FileText, Plus } from 'lucide-react'
import { AppLayout } from '@/components/layouts/AppLayout'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { usePrescriptions } from '@/hooks/use-prescriptions'
import { toPatientOptions } from '@/lib/patients/patient-options'
import { useAllowed } from '@/lib/patients/use-allowed'
import type { Prescription } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CancelPrescriptionDialog } from './components/CancelPrescriptionDialog'
import { PrescriptionDialog, type PrescriptionDialogTarget } from './components/PrescriptionDialog'
import { PrescriptionFilters } from './components/PrescriptionFilters'
import { PrescriptionTable } from './components/PrescriptionTable'
import { PrescriptionView } from './components/PrescriptionView'
import { usePrescriptionListState } from './list-query'
import type { PrescriptionFormData } from './prescription-form-values'
import { isInList, NO_FILTERS, toListQuery } from './prescription-list'

export default function PrescriptionsPage() {
  const t = useTranslations('prescriptions')
  const [{ filters, search }, updateList] = usePrescriptionListState()
  const [dialogTarget, setDialogTarget] = useState<PrescriptionDialogTarget | null>(null)
  const [viewTarget, setViewTarget] = useState<Prescription | null>(null)
  const [cancelTarget, setCancelTarget] = useState<Prescription | null>(null)
  const [newestId, setNewestId] = useState('')

  const isAllowed = useAllowed()
  const canEdit = isAllowed('prescriptions.edit')

  const {
    prescriptions,
    loading,
    isRefreshing,
    loadFailed,
    refresh,
    patients,
    loadingPatients,
    patientsFailed,
    loadPatients,
    createPrescription,
    updatePrescription,
    cancelPrescription,
    downloadPDF,
    isDownloading,
  } = usePrescriptions(toListQuery(filters))

  const patientList = useMemo(() => ({
    options: toPatientOptions(patients).sort((a, b) => a.label.localeCompare(b.label, 'es')),
    loading: loadingPatients,
    failed: patientsFailed,
    reload: () => void loadPatients(),
  }), [loadPatients, loadingPatients, patients, patientsFailed])

  // As the list has it now. Somebody else can correct it while it is open, and it would show the dose of before
  const viewed = viewTarget && (prescriptions.find(({ id }) => id === viewTarget.id) ?? viewTarget)

  /** What is new has to be seen, or it looks like it was not saved. The filters and the search that would hide it go away */
  const create = async (prescription: PrescriptionFormData, requestId?: string) => {
    const result = await createPrescription(prescription, requestId)
    if (!result.saved) return result
    setNewestId(result.saved.id)
    if (!isInList(result.saved, filters, search)) updateList({ filters: NO_FILTERS, search: '' })
    return result
  }

  const openEditor = (prescription: Prescription) => {
    setViewTarget(null)
    setDialogTarget({ kind: 'edit', prescription })
  }

  return (
    <AppLayout>
      {/* The space at the bottom lets the last row clear the floating assistant button. Phones already have it */}
      <div className="container mx-auto max-w-7xl space-y-6 p-4 sm:p-6 sm:pb-24">
        <PageHeader
          title={t('title')}
          description={t('description')}
          actions={isAllowed('prescriptions.create') && (
            <Button onClick={() => setDialogTarget({ kind: 'create' })}>
              <Plus className="mr-2 h-4 w-4" />
              {t('actions.new')}
            </Button>
          )}
        />

        <PrescriptionFilters
          filters={filters}
          onFiltersChange={(changed) => updateList({ filters: changed })}
          patients={patientList}
        />

        {loadFailed ? (
          <EmptyState
            role="alert"
            className="rounded-xl border bg-card shadow-sm"
            icon={<FileText />}
            title={t('load_failed.title')}
            description={t('load_failed.description')}
            action={<Button onClick={() => refresh()}>{t('actions.retry')}</Button>}
          />
        ) : (
          <div aria-busy={isRefreshing} className={cn('transition-opacity', isRefreshing && 'opacity-60')}>
            <PrescriptionTable
              prescriptions={prescriptions}
              loading={loading}
              filters={filters}
              search={search}
              newestId={newestId}
              onSearch={(changed) => updateList({ search: changed })}
              onView={setViewTarget}
              onEdit={canEdit ? openEditor : undefined}
              onCancel={isAllowed('prescriptions.delete') ? setCancelTarget : undefined}
              onDownloadPDF={isAllowed('prescriptions.print') ? downloadPDF : undefined}
              isDownloading={isDownloading}
            />
          </div>
        )}

        <PrescriptionDialog
          target={dialogTarget}
          onClose={() => setDialogTarget(null)}
          patients={patientList}
          onCreate={create}
          onUpdate={updatePrescription}
        />

        <PrescriptionView
          prescription={viewed}
          onClose={() => setViewTarget(null)}
          onEdit={canEdit ? openEditor : undefined}
        />

        <CancelPrescriptionDialog
          prescription={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onCancel={cancelPrescription}
        />
      </div>
    </AppLayout>
  )
}
