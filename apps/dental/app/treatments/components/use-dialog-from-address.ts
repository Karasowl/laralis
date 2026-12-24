import { useEffect, type Dispatch, type SetStateAction } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { withClinic } from '@/lib/patients/use-clinic-id'
import { getLocalDateISO } from '@/lib/utils'
import type { TreatmentDialogTarget } from './TreatmentDialog'

type OpenDialog = Dispatch<SetStateAction<TreatmentDialogTarget | null>>

/** The calendar opens the form through the address: a new appointment at a time, or one to edit */
export function useDialogFromAddress(clinicId: string | undefined, open: OpenDialog) {
  const t = useTranslations()
  const searchParams = useSearchParams()

  useEffect(() => {
    // From the address itself: once it is cleaned below there is nothing left to open
    const params = new URLSearchParams(window.location.search)
    const editId = params.get('edit')
    const isCreate = params.get('create') === 'true'
    if (!editId && !isCreate) return

    if (isCreate) {
      open({
        kind: 'create',
        values: {
          patient_id: params.get('patient_id') ?? '',
          treatment_date: params.get('date') || getLocalDateISO(),
          treatment_time: params.get('time') ?? '',
        },
      })
    } else {
      const notice = toast.loading(t('common.loading'))
      fetch(withClinic(`/api/treatments/${editId}`, clinicId))
        .then(async (response) => {
          if (!response.ok) throw new Error(`Treatment answered ${response.status}`)
          const { data: treatment } = await response.json()
          // By now the person may be writing in another one, which would turn into this one
          open((current) => current ?? { kind: 'edit', treatment })
        })
        .catch(() => toast.error(t('treatments.openFailed')))
        .finally(() => toast.dismiss(notice))
    }

    for (const key of ['create', 'date', 'time', 'edit']) params.delete(key)
    const query = params.toString()
    window.history.replaceState(null, '', query ? `?${query}` : window.location.pathname)
  }, [clinicId, open, searchParams, t])
}
