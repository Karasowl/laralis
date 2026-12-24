'use client'

import { useCallback, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { PatientErrorCode } from '@/app/api/patients/errors'
import { describePatientError, getPatientFieldError } from '@/app/patients/error-messages'
import type { PatientActivity } from '@/lib/patients/patient-activity'
import { useClinicId, withClinic } from '@/lib/patients/use-clinic-id'
import type { Patient } from '@/lib/types'
import type { ZPatientForm } from '@/lib/zod'
import { useApi } from './use-api'
import { useSwrCrud } from './use-swr-crud'

/** `activity` is null without treatments, and missing for who may not see them */
export type ListedPatient = Patient & { activity?: PatientActivity | null }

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
  code?: PatientErrorCode
  fieldError?: { field: keyof ZPatientForm; message: string } | null
}

const WITH_ACTIVITY = { include_activity: 'true' }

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

  /** Sends one change and refreshes the list. The person always hears how it ended */
  const { refresh } = crud
  const save = useCallback(async (
    path: string,
    method: 'POST' | 'PUT' | 'DELETE',
    body: object | undefined,
    messages: { failed: string; saved: string }
  ): Promise<PatientSaveResult> => {
    try {
      const response = await fetch(withClinic(`/api/patients${path}`, clinicId), {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: body && JSON.stringify({ ...body, clinic_id: clinicId }),
      })
      // Deleted from another tab, or by a first try whose answer got lost: it is what was asked
      const alreadyDeleted = method === 'DELETE' && response.status === 404
      if (!response.ok && !alreadyDeleted) {
        const error = await response.json().catch(() => ({}))
        toast.error(describePatientError(t, response.status, error, messages.failed))
        // It may have been changed from another tab: bring what is saved now
        void refresh()
        return { ok: false, code: error.code, fieldError: getPatientFieldError(error) }
      }
      toast.success(messages.saved)
    } catch (error) {
      console.error('Error saving patient:', error)
      toast.error(t('treatments.errors.connectionLost'))
      // It may have been saved before the connection was lost
      void refresh()
      return { ok: false }
    }

    await refresh()
    return { ok: true }
  }, [clinicId, refresh, t])

  /** `requestId` names the form that is open: sent twice, it is saved once */
  const createPatient = useCallback((patient: ZPatientForm, requestId?: string) =>
    save('', 'POST', { ...patient, request_id: requestId }, {
      failed: t('common.createError', { entity }),
      saved: t('common.createSuccess', { entity }),
    }), [entity, save, t])

  const updatePatient = useCallback((id: string, changes: Partial<ZPatientForm>) =>
    save(`/${id}`, 'PUT', changes, {
      failed: t('common.updateError', { entity }),
      saved: t('common.updateSuccess', { entity }),
    }), [entity, save, t])

  const deletePatient = useCallback((id: string) =>
    save(`/${id}`, 'DELETE', undefined, {
      failed: t('common.deleteError', { entity }),
      saved: t('common.deleteSuccess', { entity }),
    }), [entity, save, t])

  return {
    patients: crud.items,
    /** Nothing on screen yet. A refresh keeps the list that is already there */
    loading: crud.loading && crud.response === undefined,
    loadFailed: !crud.loading && !crud.isValidating && crud.response === undefined,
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
  createCampaign: (campaign: { name: string; platform_id: string }) => Promise<Campaign | null>
}

/** What the form offers to say where a patient came from. Asked for only while the form is open */
export function usePatientOrigins(isOpen: boolean): PatientOrigins {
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

  const createCampaign: PatientOrigins['createCampaign'] = async (campaign) => {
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
    createCampaign,
  }
}
