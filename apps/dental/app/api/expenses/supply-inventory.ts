import { listConvexDocumentsByClinic, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { isInStock } from './expense-filters'
import { getClinicRecord } from './expense-links'

export const portionsPerPresentation = (supply: Record<string, unknown>) => {
  const raw = supply.portions_per_presentation ?? supply.portions ?? 1
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : 1
}

type Purchase = {
  related_supply_id?: string | null
  quantity?: number | null
  auto_processed?: boolean
  parent_expense_id?: string | null
  amount_cents?: number
  expense_date?: string
}

/** Returns false when the clinic does not have the supply */
async function addPresentations(
  clinicId: string, supplyId: string | null | undefined, presentations: number, newExpenseId: string | null = null
) {
  const supply = await getClinicRecord('supplies', supplyId, clinicId)
  if (!supplyId || !supply) return false
  // A first attempt added them and stopped before the expense was stored
  if (newExpenseId && supply.last_stock_expense_id === newExpenseId) return true
  if (presentations !== 0) {
    const portions = presentations * portionsPerPresentation(supply)
    await patchConvexDocumentByLegacyId('supplies', supplyId, {
      stock_quantity: Math.max(0, (Number(supply.stock_quantity) || 0) + portions),
      last_stock_expense_id: newExpenseId,
      updated_at: new Date().toISOString(),
    })
  }
  return true
}

export const buysTheSame = (before: Purchase, after: Purchase) =>
  (before.related_supply_id || null) === (after.related_supply_id || null) &&
  (before.quantity || 0) === (after.quantity || 0)

export const paysTheSame = (before: Purchase, after: Purchase) =>
  before.amount_cents === after.amount_cents && before.expense_date === after.expense_date

/**
 * Moves the stock from what the expense had added to what it buys now. Only the difference
 * is applied, because part of the purchase may have been used already. With 5 portions,
 * 2 boxes of 10 make 25. After using 22 there are 3, and correcting the purchase to
 * 3 boxes must leave 13. Returns whether the purchase is in the stock.
 */
export async function movePurchasedStock(
  clinicId: string, before: Purchase | null, after: Purchase | null, newExpenseId?: string
) {
  const added = before && isInStock(before) ? before.quantity || 0 : 0
  const bought = after?.quantity || 0

  if (before && after && before.related_supply_id === after.related_supply_id) {
    return (await addPresentations(clinicId, after.related_supply_id, bought - added)) && bought > 0
  }
  await addPresentations(clinicId, before?.related_supply_id, -added)
  return (await addPresentations(clinicId, after?.related_supply_id, bought, newExpenseId)) && bought > 0
}

/**
 * Last price and date of a supply, read from its newest purchase. Reading them again covers
 * a corrected price or date, a deleted expense and an old invoice registered late.
 */
export async function refreshLastPurchase(clinicId: string, supplyIds: Array<string | null | undefined>) {
  const ids = Array.from(new Set(supplyIds.filter(Boolean))) as string[]
  if (ids.length === 0) return

  const expenses = await listConvexDocumentsByClinic('expenses', clinicId) as Array<Record<string, any>>
  const order = (expense: Record<string, any>) => `${expense.expense_date} ${expense.created_at || ''}`
  for (const id of ids) {
    if (!(await getClinicRecord('supplies', id, clinicId))) continue
    const last = expenses
      .filter((expense) => expense.related_supply_id === id && expense.quantity > 0)
      .sort((a, b) => order(b).localeCompare(order(a)))[0]
    await patchConvexDocumentByLegacyId('supplies', id, {
      last_purchase_price_cents: last ? Math.round(last.amount_cents / last.quantity) : null,
      last_purchase_date: last?.expense_date ?? null,
      updated_at: new Date().toISOString(),
    })
  }
}

const missingColumnFromSupabaseError = (error: { message?: string } | null | undefined) => {
  const match = error?.message?.match(/Could not find the '([^']+)' column/)
  return match?.[1] || null
}

export const updateSupplyInventory = async (supplyId: string, payload: Record<string, unknown>) => {
  let attemptedPayload = { ...payload }
  let result = await supabaseAdmin
    .from('supplies')
    .update(attemptedPayload)
    .eq('id', supplyId)

  for (let attempts = 0; result.error && attempts < 5; attempts += 1) {
    const missingColumn = missingColumnFromSupabaseError(result.error)
    if (!missingColumn || !(missingColumn in attemptedPayload)) break

    const { [missingColumn]: _removed, ...nextPayload } = attemptedPayload
    attemptedPayload = nextPayload
    result = await supabaseAdmin
      .from('supplies')
      .update(attemptedPayload)
      .eq('id', supplyId)
  }

  return result
}
