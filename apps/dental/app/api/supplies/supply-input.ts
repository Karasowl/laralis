import { NextResponse } from 'next/server'
import type { z } from 'zod'
import { pesosToCents } from '@/lib/money'
import { numberFrom } from '@/lib/validation'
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
/** An edit brings only what the person changed */
export type SupplyChanges = Partial<SupplyInput>

/** The clean values of a request, or the key of the text that says what is wrong with them. */
const readWith = <T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>) => (body: Record<string, unknown>): { data: T } | { problem: string } => {
  // An empty value counts as not sent
  const sent = Object.fromEntries(Object.entries(body).filter(([, value]) => value !== null && value !== ''))
  if ('price_pesos' in sent) sent.price_cents = pesosToCents(numberFrom(sent.price_pesos))
  const parsed = schema.safeParse(sent)
  return parsed.success ? { data: parsed.data } : { problem: parsed.error.issues[0].message }
}

export const readSupplyInput = readWith(inputSchema)
export const readSupplyChanges = readWith(inputSchema.partial())

/** Some screens show `error` and others `message`, so both carry the same text. */
export const refuse = (text: string, status: number) => NextResponse.json({ error: text, message: text }, { status })
