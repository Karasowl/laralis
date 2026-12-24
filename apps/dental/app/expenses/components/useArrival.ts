import { useCallback, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { requestErrorMessage, sendJson } from '@/lib/api/browser'
import type { ExpenseWithRelations } from '@/lib/types/expenses'

/** Whether this expense waits for somebody to say that its boxes arrived. Without its supply there is no stock to add to. */
export const isArrivalPending = (expense: ExpenseWithRelations) => Boolean(expense.arrival_pending && expense.supply)

/** Says that a repeated purchase arrived, so its boxes enter the stock */
export function useArrival(clinicId: string | null | undefined, refresh: () => Promise<void>) {
  const t = useTranslations()
  const sending = useRef(false)

  return useCallback(async (expense: ExpenseWithRelations) => {
    if (!clinicId || sending.current) return
    sending.current = true
    try {
      const { data } = await sendJson<{ data: ExpenseWithRelations }>(
        `/api/expenses/${expense.id}/arrival?clinicId=${encodeURIComponent(clinicId)}`
      )
      const portions = (data.quantity ?? 0) * (data.portions_per_presentation ?? 0)
      toast.success(t('expenses.messages.arrived', { portions, supply: data.supply?.name ?? '' }))
    } catch (error) {
      toast.error(requestErrorMessage(error, t))
    } finally {
      sending.current = false
    }
    // Also after a failure, because the change may have arrived without its answer
    void refresh()
  }, [clinicId, refresh, t])
}
