import { supabaseAdmin } from '@/lib/supabaseAdmin'

export const portionsPerPresentation = (supply: Record<string, unknown>) => {
  const raw = supply.portions_per_presentation ?? supply.portions ?? 1
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : 1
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
