'use client'

import { useCallback, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { PatientErrorCode, SameNamePatient } from '@/app/api/patients/errors'
import { describePatientError, getPatientFieldError } from '@/app/patients/error-messages'
import type { NewPatient, PatientChanges } from '@/app/patients/patient-form-values'
import { changeCachedLists, useLoadFailed, withoutRow, withSavedRow } from '@/lib/patients/cached-lists'
import type { PatientActivity } from '@/lib/patients/patient-activity'
import { sendChange } from '@/lib/patients/send-change'
import { useClinicId, withClinic } from '@/lib/patients/use-clinic-id'
import type { Patient } from '@/lib/types'
import type { ZPatientForm } from '@/lib/zod'
import { useApi } from './use-api'
import { useSwrCrud } from './use-swr-crud'

/**
 * What `toListedPatient` lets through, which is not the whole record. A field that is not here does not
 * reach the screen. `activity` is null without treatments, and missing for who may not see them.
 */
export type ListedPatient = Pick<
  Patient,
  'id' | Exclude<keyof ZPatientForm, 'source_id'> | 'referred_by' | 'campaign' | 'platform'
> & {
  activity?: PatientActivity | null
}

export interface Campaign {
  id: string
  name: string
  is_active?: boolean
}

export interface Platform {
  id: string
  name: string
  display_name?: string
}

/** Why it was not saved, when the server gave a reason, and the field to correct */
export interface PatientSaveResult {
  ok: boolean
  /** As it was stored */
  saved?: ListedPatient
  code?: PatientErrorCode
  /** No answer came, or the server broke halfway, so it may be saved */
  isLost?: boolean
  /** What it says now, when somebody else wrote in it with the form open */
  changed?: { notes?: string }
  fieldError?: { field: keyof ZPatientForm; message: string } | null
  /** Who already has that name. With `allow_same_name` it is saved as somebody else */
  sameName?: SameNamePatient[]
}

const WITH_ACTIVITY = { include_activity: 'true' }

/** Which name of the list goes with each id */
const ORIGIN_NAMES = { campaign_id: 'campaign', platform_id: 'platform', referred_by_patient_id: 'referred_by' } as const

export function usePatients() {
  const t = useTranslations()
  const entity = t('entities.patient')
  const crud = useSwrCrud<ListedPatient>({
    endpoint: '/api/patients',
    entityName: entity,
    includeClinicId: true,
    staticParams: WITH_ACTIVITY,
    revalidateOnFocus: true,
  })

  const clinicId = useClinicId()
  const loadFailed = useLoadFailed(crud, String(clinicId))

  /** Sends one change and shows it in the list. The person always hears how it ended */
  const { refresh } = crud
  const save = useCallback(async (
    path: string,
    method: 'POST' | 'PUT' | 'DELETE',
    body: object | undefined,
    messages: { failed: string; saved: string },
    show: (patients: ListedPatient[], saved: ListedPatient | undefined) => ListedPatient[]
  ): Promise<PatientSaveResult> => {
    try {
      const response = await sendChange(`/api/patients${path}`, method, body, clinicId)
      const result = await response.json().catch(() => ({}))
      // Deleted from another tab, or by a first try whose answer got lost: it is what was asked
      const alreadyDeleted = method === 'DELETE' && response.status === 404
      if (!response.ok && !alreadyDeleted) {
        const sameName: SameNamePatient[] | undefined = result.data?.same_name
        // The window that asks whether it is somebody else says it
        if (!sameName) toast.error(describePatientError(t, response.status, result, messages.failed))
        return {
          ok: false,
          code: result.code,
          isLost: response.status >= 500,
          changed: result.changed,
          fieldError: getPatientFieldError(result),
          sameName,
        }
      }
      toast.success(messages.saved)
      void changeCachedLists<ListedPatient>('/api/patients', (patients) => show(patients, result.data))
      return { ok: true, saved: result.data }
    } catch (error) {
      console.error('Error saving patient:', error)
      toast.error(t('treatments.errors.connectionLost'))
      return { ok: false, isLost: true }
    } finally {
      // However it ended: another tab may have changed it, and it may be saved even without an answer
      void refresh()
    }
  }, [clinicId, refresh, t])

  /** `requestId` names the form that is open: sent twice, it is saved once */
  const createPatient = useCallback((patient: NewPatient, requestId?: string) =>
    save('', 'POST', { ...patient, request_id: requestId }, {
      failed: t('common.createError', { entity }),
      saved: t('common.createSuccess', { entity }),
    }, (patients, saved) => (saved ? [saved, ...withoutRow(patients, saved.id)] : patients)), [entity, save, t])

  const updatePatient = useCallback((id: string, changes: PatientChanges) =>
    save(`/${id}`, 'PUT', changes, {
      failed: t('common.updateError', { entity }),
      saved: t('common.updateSuccess', { entity }),
    }, (patients, saved) => withSavedRow(patients, id, saved, ORIGIN_NAMES)), [entity, save, t])

  const deletePatient = useCallback((id: string) =>
    save(`/${id}`, 'DELETE', undefined, {
      failed: t('common.deleteError', { entity }),
      saved: t('common.deleteSuccess', { entity }),
    }, (patients) => withoutRow(patients, id)), [entity, save, t])

  return {
    patients: crud.items,
    /** Nothing on screen yet. A refresh keeps the list that is already there */
    loading: crud.loading && crud.response === undefined,
    loadFailed,
    fetchPatients: refresh,
    createPatient,
    updatePatient,
    deletePatient,
  }
}

export interface PatientOrigins {
  campaigns: Campaign[]
  platforms: Platform[]
  /** `unavailable` when they failed to load, or the person may not see campaigns */
  status: 'loading' | 'ready' | 'unavailable'
  /** Missing when this person may not add them */
  createCampaign?: (campaign: { name: string; platform_id: string }) => Promise<Campaign | null>
}

/** What the form offers to say where a patient came from. Asked for only while the form is open */
export function usePatientOrigins(isOpen: boolean, canCreateCampaigns: boolean): PatientOrigins {
  const t = useTranslations()
  const clinicId = useClinicId()
  const campaignsApi = useApi<{ data: Campaign[] }>(withClinic('/api/marketing/campaigns', clinicId))
  const platformsApi = useApi<{ data: Platform[] }>(withClinic('/api/marketing/platforms', clinicId))
  const campaigns = campaignsApi.data?.data
  const platforms = platformsApi.data?.data

  useEffect(() => {
    if (!isOpen) return
    // Without a warning: whoever registers patients may not have access to campaigns
    void campaignsApi.execute({ showErrorToast: false })
    void platformsApi.execute({ showErrorToast: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  const createCampaign: NonNullable<PatientOrigins['createCampaign']> = async (campaign) => {
    const result = await campaignsApi.post(
      { ...campaign, clinic_id: clinicId },
      { showErrorToast: false, updateState: false }
    )
    if (!result.success) {
      toast.error(t('common.createError', { entity: t('patients.entities.campaign') }))
      return null
    }
    await campaignsApi.execute({ showErrorToast: false })
    // The type of the hook is the one of the list, and creating answers with only one
    return (result.data as unknown as { data: Campaign }).data
  }

  const hasFailed = (!campaigns && campaignsApi.error) || (!platforms && platformsApi.error)

  return {
    campaigns: campaigns ?? [],
    platforms: platforms ?? [],
    status: hasFailed ? 'unavailable' : campaigns && platforms ? 'ready' : 'loading',
    createCampaign: canCreateCampaigns ? createCampaign : undefined,
  }
}
