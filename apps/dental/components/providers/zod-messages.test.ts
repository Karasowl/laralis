import { describe, expect, it } from 'vitest'
import { createTranslator } from 'use-intl'
import { z } from 'zod'
import es from '@/messages/es.json'
import { createZodMessages } from './zod-messages'

const t = createTranslator({ locale: 'es', messages: es, namespace: 'validation' })
const errorMap = createZodMessages(t as never)

const errors = (schema: z.ZodTypeAny, value: unknown): Record<string, string[] | undefined> =>
  schema.safeParse(value, { errorMap }).error?.flatten().fieldErrors ?? {}

// The rules of a form that does not bring its own texts
const supply = z.object({
  name: z.string().min(1),
  price: z.coerce.number().positive().max(Number.MAX_SAFE_INTEGER / 100),
  portions: z.coerce.number().int().min(1),
  months: z.coerce.number().int().multipleOf(12).optional(),
  workDays: z.coerce.number().max(31).optional(),
  email: z.string().email().optional(),
})
const valid = { name: 'Guantes', price: 10, portions: 1 }

describe('messages of the forms', () => {
  it('asks for what is missing in Spanish', () => {
    const found = errors(supply, { name: '', price: 0, portions: 0 })

    expect(found.name).toEqual(['Este campo es requerido'])
    expect(found.price).toEqual(['Debe ser mayor que 0'])
    expect(found.portions).toEqual(['Debe ser al menos 1'])
    expect(errors(supply, { price: 1, portions: 1 }).name).toEqual(['Este campo es requerido'])
  })

  it('says the limits of each number', () => {
    expect(errors(supply, { ...valid, workDays: 32 }).workDays).toEqual(['Debe ser máximo 31'])
    expect(errors(supply, { ...valid, workDays: 'abc' }).workDays).toEqual(['Debe ser un número'])
  })

  it('does not answer a huge amount with another huge number', () => {
    expect(errors(supply, { ...valid, price: 1e17 }).price).toEqual(['El número es demasiado grande'])
  })

  it('explains emails, whole numbers and years', () => {
    expect(errors(supply, { ...valid, email: 'ana@' }).email).toEqual(['Debe ser un correo válido'])
    expect(errors(supply, { ...valid, portions: 2.5 }).portions).toEqual(['Debe ser un número entero'])
    expect(errors(supply, { ...valid, months: 13 }).months).toEqual(['Debe ser múltiplo de 12'])
  })

  it('leaves alone the text that a form brings', () => {
    const own = z.object({ name: z.string().min(1, 'Escribe el nombre') })

    expect(errors(own, { name: '' }).name).toEqual(['Escribe el nombre'])
  })
})
