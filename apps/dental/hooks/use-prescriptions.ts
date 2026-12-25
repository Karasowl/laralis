'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { describePrescriptionError } from '@/app/prescriptions/error-messages'
import { readFileName, saveFile } from '@/app/prescriptions/pdf-file'
import type { PrescriptionChanges, PrescriptionFormData } from '@/app/prescriptions/prescription-form-values'
import { changeCachedLists, useLoadFailed, withSavedRow } from '@/lib/patients/cached-lists'
import { sendChange } from '@/lib/patients/send-change'
import { useChoices } from '@/lib/patients/use-choices'
import { useClinicId, withClinic } from '@/lib/patients/use-clinic-id'
import type { Patient, Prescription } from '@/lib/types'
import { useSwrCrud } from './use-swr-crud'

/** The first one of the day takes several seconds. After this it is not coming, and no other could be asked for */
const LONGEST_PDF_MS = 60_000

export interface PrescriptionSaveResult {
  ok: boolean
  /** As it was stored */
  saved?: Prescription
  /** No answer came, or the server broke halfway, so it may be saved */
  isLost?: boolean
  /** What it says now, when somebody else wrote in it with the form open */
  changed?: Partial<Pick<Prescription, 'patient_id' | 'diagnosis' | 'notes' | 'items'>>
}

interface UsePrescriptionsOptions {
  patientId?: string
  treatmentId?: string
  status?: string
  startDate?: string
  endDate?: string
}

export function usePrescriptions(options: UsePrescriptionsOptions = {}) {
  const { patientId, treatmentId, status, startDate, endDate } = options
  const t = useTranslations()
  const clinicId = useClinicId()

  const staticParams = useMemo(() => {
    const params: Record<string, string> = {}
    if (patientId) params.patientId = patientId
    if (treatmentId) params.treatmentId = treatmentId
    if (status) params.status = status
    if (startDate) params.startDate = startDate
    if (endDate) params.endDate = endDate
    return params
  }, [patientId, treatmentId, status, startDate, endDate])

  const crud = useSwrCrud<Prescription>({
    endpoint: '/api/prescriptions',
    entityName: t('prescriptions.title'),
    includeClinicId: true,
    staticParams,
  })
  const { refresh } = crud
  const loadFailed = useLoadFailed(crud, JSON.stringify([clinicId, staticParams]))

  const patientChoices = useChoices<Patient>('/api/patients')
  /** What was just saved is not in the list until it is read again */
  const [isUpdating, setIsUpdating] = useState(false)

  /** Sends one change, says how it ended, once, and shows it in the list */
  const save = useCallback(async (
    path: string,
    method: 'POST' | 'PUT' | 'DELETE',
    body: object | undefined,
    savedMessage: string
  ): Promise<PrescriptionSaveResult> => {
    try {
      const response = await sendChange(`/api/prescriptions${path}`, method, body, clinicId)
      const result = await response.json().catch(() => null)

      // Correcting it again starts from the row on screen, so it has to be the one of now. When somebody
      // else changed it first, the answer brings theirs
      const now = method === 'DELETE' && response.ok ? { status: 'cancelled' as const } : result?.data
      void changeCachedLists<Prescription>('/api/prescriptions', (rows) => withSavedRow(rows, path.slice(1), now))

      if (!response.ok) {
        toast.error(describePrescriptionError(t, response.status, result, t('prescriptions.messages.error')))
        return { ok: false, isLost: response.status >= 500, changed: result?.changed }
      }
      toast.success(savedMessage)
      return { ok: true, saved: result?.data }
    } catch (error) {
      console.error('Error saving prescription:', error)
      toast.error(t('treatments.errors.connectionLost'))
      return { ok: false, isLost: true }
    } finally {
      // However it ended: another tab may have changed it, and it may be saved even without an answer.
      // Nobody waits for the list, which on a slow connection takes several seconds
      setIsUpdating(true)
      void refresh().finally(() => setIsUpdating(false))
    }
  }, [clinicId, refresh, t])

  /** `requestId` names the form that is open: sent twice, it is saved once */
  const createPrescription = useCallback((prescription: PrescriptionFormData, requestId?: string) =>
    save('', 'POST', { ...prescription, request_id: requestId }, t('prescriptions.messages.created')), [save, t])

  const updatePrescription = useCallback((id: string, changes: PrescriptionChanges) =>
    save(`/${id}`, 'PUT', changes, t('prescriptions.messages.updated')), [save, t])

  const cancelPrescription = useCallback(async (id: string) =>
    (await save(`/${id}`, 'DELETE', undefined, t('prescriptions.messages.cancelled'))).ok, [save, t])

  const [isDownloading, setIsDownloading] = useState(false)
  // Two quick touches arrive here before the state above changes
  const isBusy = useRef(false)

  const downloadPDF = useCallback(async ({ id, prescription_number }: Pick<Prescription, 'id' | 'prescription_number'>) => {
    if (isBusy.current) return
    isBusy.current = true
    setIsDownloading(true)
    const notice = toast.loading(t('prescriptions.messages.pdf_preparing'))

    try {
      const response = await fetch(withClinic(`/api/prescriptions/${id}/pdf`, clinicId), {
        credentials: 'include',
        signal: AbortSignal.timeout?.(LONGEST_PDF_MS),
      })
      if (response.ok) {
        saveFile(await response.blob(), readFileName(response.headers.get('Content-Disposition'), `${prescription_number}.pdf`))
        toast.success(t('prescriptions.messages.pdf_downloaded'), { id: notice })
      } else {
        const result = await response.json().catch(() => null)
        toast.error(describePrescriptionError(t, response.status, result, t('prescriptions.messages.pdf_error')), { id: notice })
      }
    } catch (error) {
      console.error('Error downloading prescription:', error)
      toast.error(t('auth.errors.networkError'), { id: notice })
    } finally {
      isBusy.current = false
      setIsDownloading(false)
    }
  }, [clinicId, t])

  return {
    prescriptions: crud.items,
    /** Nothing to show yet */
    loading: crud.loading && crud.response === undefined,
    /** What is on screen is not what was asked for: the filter is another, or something was just saved */
    isRefreshing: (crud.loading || isUpdating) && crud.response !== undefined,
    loadFailed,
    refresh,

    patients: patientChoices.rows,
    loadingPatients: patientChoices.loading,
    patientsFailed: patientChoices.failed,
    loadPatients: patientChoices.reload,

    createPrescription,
    updatePrescription,
    cancelPrescription,
    downloadPDF,
    isDownloading,
  }
}
