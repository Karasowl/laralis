import { NextResponse } from 'next/server'
import { getTranslations } from 'next-intl/server'
import { forbiddenIfMissingPermission } from '@/lib/permissions'

/** The rest of a service can be edited without it, and it always keeps the price it had */
export const canSetPrices = async (userId: string, clinicId: string) =>
  !(await forbiddenIfMissingPermission(userId, clinicId, 'services.set_prices'))

export async function pricePermissionError() {
  const text = (await getTranslations('services.errors'))('price_permission')
  return NextResponse.json({ error: text, message: text }, { status: 403 })
}
