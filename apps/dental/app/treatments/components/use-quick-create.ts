import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { SameNamePatient } from '@/app/api/patients/errors'
import type { SameNameDialogProps } from '@/app/patients/components/SameNameDialog'
import { describePatientError } from '@/app/patients/error-messages'
import type { SelectOption } from '@/components/ui/select-with-create'
import type { Patient, Service } from '@/hooks/use-treatments'
import { ApiError } from '@/lib/api/browser'
import { toPatientOptions } from '@/lib/patients/patient-options'
import { sendChange } from '@/lib/patients/send-change'
import { describeTreatmentError } from '../error-messages'

export const toServiceOption = (service: Pick<Service, 'id' | 'name'>): SelectOption => ({
  value: service.id,
  label: service.name,
})

/** Adds the patient or the service that is missing, without leaving the form of the treatment */
export function useQuickCreate(clinicId: string | undefined, loadRelatedData: () => Promise<unknown>) {
  const t = useTranslations()
  const [asking, setAsking] = useState<{ others: SameNamePatient[]; answer: (isSomebodyElse: boolean) => void } | null>(null)

  const askIfSomebodyElse = (others: SameNamePatient[]) => new Promise<boolean>((resolve) => {
    const answer = (isSomebodyElse: boolean) => {
      setAsking(null)
      resolve(isSomebodyElse)
    }
    setAsking({ others, answer })
  })

  /** Throws when it is not created, which is how the picker knows it has to stay open */
  const quickCreate = async <Created>(
    endpoint: string,
    body: object,
    describe: typeof describePatientError,
    isSomebodyElse?: (others: SameNamePatient[]) => Promise<boolean>
  ): Promise<Created> => {
    const answer = await sendChange(endpoint, 'POST', body, clinicId)
      .then(async (response) => ({ response, result: await response.json().catch(() => ({})) }))
      .catch(() => null)
    // Also when it was refused, or its answer got lost: it may exist, and has to be there to choose
    void loadRelatedData()
    if (answer?.response.ok) return answer.result.data ?? answer.result

    if (isSomebodyElse && answer?.result.data?.same_name) {
      if (await isSomebodyElse(answer.result.data.same_name)) {
        return quickCreate(endpoint, { ...body, allow_same_name: true }, describe)
      }
      // Going back is not a failure, and with this the picker says that the patient is already in the list
      throw new ApiError(answer.response.status, answer.result)
    }

    const reason = answer
      ? describe(t, answer.response.status, answer.result, '')
      : t('treatments.errors.connectionLost')
    // The picker only says that it failed. The reason goes after that, or it would be behind it
    if (reason) setTimeout(() => toast.error(reason))
    throw new Error(`${endpoint} did not create it`)
  }

  /**
   * The last one that was tried. It may be saved even if its answer got lost, so corrected in the same
   * quick window, or sent again just the same, it is that patient and not a second one.
   */
  const quickPatient = useRef<{ window?: Element; sent: string; id?: string }>()

  const createPatient = async (data: Record<string, unknown>) => {
    const sent = JSON.stringify(data)
    const quickWindow = Array.from(document.querySelectorAll('[role="dialog"]')).pop()
    const last = quickPatient.current
    const isSamePatient = last !== undefined && (last.window === quickWindow || last.sent === sent)
    const id = isSamePatient ? last.id : crypto.randomUUID?.()
    quickPatient.current = { window: quickWindow, sent, id }
    const created = await quickCreate<Patient>('/api/patients', { ...data, request_id: id }, describePatientError, async (others) =>
      // Whoever got tired of waiting and closed it is doing something else by now
      Boolean(quickWindow?.isConnected) && askIfSomebodyElse(others))
    return toPatientOptions([created])[0]
  }

  const createService = async (data: Record<string, unknown>) => toServiceOption(await quickCreate('/api/services', {
    name: data?.name,
    est_minutes: Number(data?.est_minutes || data?.duration_minutes || 0),
    description: data?.description || undefined,
    category: data?.category || undefined,
  }, describeTreatmentError))

  const sameName: SameNameDialogProps = {
    others: asking?.others ?? null,
    onClose: () => asking?.answer(false),
    onConfirm: () => asking?.answer(true),
  }

  return { createPatient, createService, sameName }
}
