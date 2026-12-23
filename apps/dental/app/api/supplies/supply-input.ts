import { NextResponse } from 'next/server'
import type { z } from 'zod'
import { pesosToCents } from '@/lib/money'
import { zSupply } from '@/lib/zod'

// The clinic comes from the session and the cost per portion is worked out when reading
const inputSchema = zSupply.pick({
  name: true,
  category: true,
  presentation: true,
  price_cents: true,
  portions: true,
  stock_quantity: true,
  min_stock_alert: true,
})

export type SupplyInput = z.infer<typeof inputSchema>

/** The clean supply of a request, or the key of the text that says what is wrong with it. */
export function readSupplyInput(body: Record<string, unknown>): { data: SupplyInput } | { problem: string } {
  // An empty value counts as not sent
  const sent = Object.fromEntries(Object.entries(body).filter(([, value]) => value !== null && value !== ''))
  if ('price_pesos' in sent) sent.price_cents = pesosToCents(Number(sent.price_pesos))
  const parsed = inputSchema.safeParse(sent)
  return parsed.success ? { data: parsed.data } : { problem: parsed.error.issues[0].message }
}

/** Some screens show `error` and others `message`, so both carry the same text. */
export const refuse = (text: string, status: number) => NextResponse.json({ error: text, message: text }, { status })
