import { describe, expect, it } from 'vitest'
import { createTranslator } from 'use-intl'
import es from '@/messages/es.json'
import { zAssetForm, zFixedCostForm, zPatientForm, zSettingsTimeForm, zSupplyForm } from '@/lib/zod'
import { createZodMessages } from './zod-messages'

const t = createTranslator({ locale: 'es', messages: es, namespace: 'validation' })
const errorMap = createZodMessages(t as never)

type Schema = { safeParse: (value: unknown, params: { errorMap: typeof errorMap }) => { success: boolean; error?: { flatten: () => { fieldErrors: Record<string, string[] | undefined> } } } }
const errors = (schema: unknown, value: unknown) =>
  (schema as Schema).safeParse(value, { errorMap }).error?.flatten().fieldErrors ?? {}

describe('messages of the forms', () => {
  it('asks for what is missing in Spanish', () => {
    const found = errors(zSupplyForm, { name: '', category: 'insumo', presentation: '', price_pesos: 0, portions: 0 })

    expect(found.name).toEqual(['Este campo es requerido'])
    expect(found.presentation).toEqual(['Este campo es requerido'])
    expect(found.price_pesos).toEqual(['Debe ser mayor que 0'])
    expect(found.portions).toEqual(['Debe ser al menos 1'])
  })

  it('says the limits of each number', () => {
    const found = errors(zSettingsTimeForm, { work_days: 32, hours_per_day: 25, real_pct: 'abc' })

    expect(found.work_days).toEqual(['Debe ser máximo 31'])
    expect(found.hours_per_day).toEqual(['Debe ser máximo 24'])
    expect(found.real_pct).toEqual(['Debe ser un número'])
  })

  it('does not answer a huge amount with another huge number', () => {
    const cost = { category: 'renta', concept: 'Local', amount_pesos: 1e17 }

    expect(errors(zFixedCostForm, cost).amount_pesos).toEqual(['El número es demasiado grande'])
  })

  it('explains emails, whole numbers and years', () => {
    expect(errors(zPatientForm, { first_name: 'Ana', last_name: 'Ruiz', email: 'ana@' }).email).toEqual(['Debe ser un correo válido'])
    expect(errors(zSupplyForm, { name: 'Guantes', category: 'x', presentation: 'Caja', price_pesos: 10, portions: 2.5 }).portions).toEqual(['Debe ser un número entero'])
    expect(errors(zAssetForm, { name: 'Sillón', purchase_price_pesos: 100, depreciation_months: 13 }).depreciation_months).toEqual(['Debe ser múltiplo de 12'])
  })

  it('accepts and rejects the same values as before', () => {
    const cost = { category: 'renta', concept: 'Local', frequency: 'monthly' }
    expect(zFixedCostForm.parse({ ...cost, amount_pesos: '8000.50' }).amount_pesos).toBe(800050)
    expect(zFixedCostForm.safeParse({ ...cost, amount_pesos: 1e15 }).success).toBe(false)
    expect(zPatientForm.safeParse({ first_name: 'Ana', last_name: 'Ruiz', email: '' }).success).toBe(true)
  })
})
