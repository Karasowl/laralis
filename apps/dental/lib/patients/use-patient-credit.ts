import { useCallback } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { describePatientError } from '@/app/patients/error-messages'
import { useSwrApi } from '@/hooks/use-swr-api'
import type { PatientCredit } from './patient-credit'
import { sendChange } from './send-change'
import { useClinicId, withClinic } from './use-clinic-id'

/** What a patient has in favor. Any change that is saved brings it again. Without a patient it asks for nothing */
export function usePatientCredit(patientId: string | null | undefined) {
  const t = useTranslations()
  const clinicId = useClinicId()
  const path = `/api/patients/${patientId}/credit`
  const { data, error, refresh } = useSwrApi<{ data: PatientCredit }>(
    patientId ? withClinic(path, clinicId) : null,
    // The one before is of another patient
    { keepPreviousData: false }
  )

  /** Gives it back to the patient. The window that asks for it says when it is done, and this one what went wrong */
  const giveBack = useCallback(async (
    amountCents: number,
    balanceCents: number,
    requestId: string | undefined
  ): Promise<{ ok: boolean; isLost?: boolean }> => {
    try {
      const response = await sendChange(path, 'POST', {
        amount_cents: amountCents,
        expected_balance_cents: balanceCents,
        request_id: requestId,
      }, clinicId)
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        toast.error(describePatientError(t, response.status, result, t('patients.credit.giveBackFailed')))
        return { ok: false, isLost: response.status >= 500 }
      }
      return { ok: true }
    } catch (cause) {
      console.error('Error giving back the credit of a patient:', cause)
      toast.error(t('treatments.errors.connectionLost'))
      return { ok: false, isLost: true }
    } finally {
      // However it ended: somebody else may have used it, and it may be saved even without an answer
      void refresh()
    }
  }, [clinicId, path, refresh, t])

  return {
    balanceCents: data?.data?.balance_cents ?? 0,
    movements: data?.data?.movements ?? [],
    /** Nothing on screen, and it could not be read */
    failed: error !== null && data === null,
    refresh,
    giveBack,
  }
}
