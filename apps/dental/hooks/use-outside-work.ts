'use client'

import { useCallback, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { PendingOutsideWork } from '@/app/api/expenses/outside-work/outside-expenses'
import { useSwrApi } from '@/hooks/use-swr-api'
import { getJsonNow } from '@/lib/api/browser'
import { formatCurrency } from '@/lib/money'
import { sendChange } from '@/lib/patients/send-change'
import { withClinic } from '@/lib/patients/use-clinic-id'

const ADDRESS = '/api/expenses/outside-work'

export interface OutsidePayment {
  treatment_id: string
  supply_id: string
  amount_cents: number
}

interface PendingAnswer {
  data: { items: PendingOutsideWork[]; total_cents: number }
}

/** Writes the payments down as expenses, and says how it ended. */
export function useSaveOutsideWork(clinicId: string | undefined) {
  const t = useTranslations('expenses.outsideWork')
  return useCallback(async (items: OutsidePayment[]) => {
    try {
      const response = await sendChange(ADDRESS, 'POST', { items }, clinicId)
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        toast.error(result.error || t('saveError'))
        return false
      }
      const { created, already, gone, total_cents: total } = result.data
      const notes = [
        created > 0 && t('saved', { count: created, amount: formatCurrency(total) }),
        // Somebody else wrote them, or an attempt that broke halfway. What was corrected here did not change them
        already > 0 && t('alreadySaved', { count: already }),
        gone > 0 && t('gone', { count: gone }),
      ].filter(Boolean).join(' ')
      if (already > 0 || gone > 0) toast.info(notes)
      else toast.success(notes)
      return true
    } catch (error) {
      console.error('Error saving the lab and the specialists:', error)
      toast.error(t('saveError'))
      return false
    }
  }, [clinicId, t])
}

/** Lab and specialists of the charged treatments of some dates that nobody wrote down. */
export function usePendingOutsideWork(clinicId: string | undefined, dates: { from?: string; to?: string }) {
  const params = new URLSearchParams(Object.entries(dates).filter(([, day]) => day) as [string, string][])
  const query = params.toString()
  const { data, refresh } = useSwrApi<PendingAnswer>(
    clinicId ? withClinic(`${ADDRESS}${query && `?${query}`}`, clinicId) : null,
    { keepPreviousData: false }
  )
  return { items: data?.data.items ?? [], totalCents: data?.data.total_cents ?? 0, refresh }
}

/** Once a treatment is done, asks for what was paid to others for it. Without an answer it stays in Gastos. */
export function useOutsideQuestion(clinicId: string | undefined, isAllowed: boolean) {
  const [items, setItems] = useState<PendingOutsideWork[] | null>(null)
  const ask = useCallback(async (treatmentIds: string[]) => {
    if (!isAllowed || !clinicId || treatmentIds.length === 0) return
    try {
      const params = new URLSearchParams(treatmentIds.map((id) => ['treatment_id', id]))
      const { data } = await getJsonNow<PendingAnswer>(withClinic(`${ADDRESS}?${params}`, clinicId))
      if (data.items.length > 0) setItems(data.items)
    } catch (error) {
      // The treatment is saved, and what is missing also waits in the expenses
      console.error('Error reading the lab and the specialists:', error)
    }
  }, [clinicId, isAllowed])
  return { items, ask, close: () => setItems(null) }
}
