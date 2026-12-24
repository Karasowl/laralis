import { describe, expect, it } from 'vitest'
import { getEntityFields, type EntityType, type EntryField } from '../contexts/EntityContextBuilder'
import { matchRecords, needsReading, readEntryValue, tidyText } from './values'

const TODAY = '2026-12-23'
const field = (entity: EntityType, name: string) => getEntityFields(entity).find((item) => item.name === name) as EntryField
const read = (entity: EntityType, name: string, raw: unknown, labels?: Record<string, string>) =>
  readEntryValue(field(entity, name), raw, TODAY, labels)

describe('readEntryValue', () => {
  it('keeps the pesos the person said, in the unit each form saves', () => {
    expect(read('supply', 'price_pesos', '500')).toEqual({ value: 500 })
    expect(read('supply', 'price_pesos', '$1,250.50 pesos')).toEqual({ value: 1250.5 })
    expect(read('expense', 'amount_cents', '500')).toEqual({ value: 50_000 })
    expect(read('service', 'base_price_cents', 900)).toEqual({ value: 90_000 })
    expect(read('expense', 'amount_cents', '19.99')).toEqual({ value: 1999 })
    // What the voice service writes for "mil doscientos cincuenta pesos con cincuenta centavos"
    expect(read('expense', 'amount_cents', '1250 pesos con 50 centavos')).toEqual({ value: 125_050 })
    expect(read('expense', 'amount_cents', '500 pesos.')).toEqual({ value: 50_000 })
    expect(read('expense', 'amount_cents', '100.50 pesos con 50 centavos')).toEqual({ problem: 'money' })
    for (const wrong of ['0', '-5', 'quinientos', '0.001', '1,5']) expect(read('expense', 'amount_cents', wrong)).toEqual({ problem: 'money' })
  })

  it('understands options in the language of the person', () => {
    const labels = { female: 'Femenino', male: 'Masculino', other: 'Otro' }
    expect(read('patient', 'gender', 'Femenino.', labels)).toEqual({ value: 'female' })
    expect(read('patient', 'gender', 'female', labels)).toEqual({ value: 'female' })
    expect(read('fixedCost', 'frequency', 'ANUAL', { yearly: 'Anual' })).toEqual({ value: 'yearly' })
    expect(read('patient', 'gender', 'mujer', labels)).toEqual({ problem: 'choice' })
  })

  it('reads dates the way they are written here, and refuses the ones that do not exist', () => {
    expect(read('expense', 'expense_date', '05/12/2026')).toEqual({ value: '2026-12-05' })
    expect(read('expense', 'expense_date', 'Hoy')).toEqual({ value: TODAY })
    expect(read('expense', 'expense_date', '2026-12-01T10:00:00Z')).toEqual({ value: '2026-12-01' })
    expect(read('expense', 'expense_date', '31/02/2026')).toEqual({ problem: 'date' })
    expect(read('expense', 'expense_date', 'ayer.')).toEqual({ value: '2026-12-22' })
    expect(read('treatment', 'treatment_date', 'Mañana')).toEqual({ value: '2026-12-24' })
    expect(read('patient', 'birth_date', '5 de mayo de 1990.')).toEqual({ value: '1990-05-05' })
    expect(read('patient', 'birth_date', '1 de septiembre del 2001')).toEqual({ value: '2001-09-01' })
    expect(read('patient', 'birth_date', 'May 5, 1990')).toEqual({ value: '1990-05-05' })
    expect(read('patient', 'birth_date', '31 de abril de 1990')).toEqual({ problem: 'date' })
    expect(read('patient', 'birth_date', '5 de mayo')).toEqual({ problem: 'date' })
    expect(read('patient', 'birth_date', '2027-01-01')).toEqual({ problem: 'futureDate' })
    expect(read('treatment', 'treatment_date', '2027-01-01')).toEqual({ value: '2027-01-01' })
  })

  it('reads quantities within the limits of the form', () => {
    expect(read('service', 'est_minutes', '45 minutos')).toEqual({ value: 45 })
    expect(read('service', 'est_minutes', '1 hora.')).toEqual({ value: 60 })
    expect(read('service', 'est_minutes', '1.5 horas')).toEqual({ value: 90 })
    expect(read('timeSetting', 'hours_per_day', '8 horas')).toEqual({ value: 8 })
    expect(read('timeSetting', 'work_days', '22 días')).toEqual({ value: 22 })
    expect(read('timeSetting', 'work_days', '8 horas')).toEqual({ problem: 'number' })
    expect(read('timeSetting', 'real_pct', '75 por ciento')).toEqual({ value: 75 })
    expect(read('asset', 'depreciation_months', '36 meses')).toEqual({ value: 36 })
    expect(read('expense', 'amount_cents', '45 minutos')).toEqual({ problem: 'money' })
    expect(read('asset', 'depreciation_months', '5 años')).toEqual({ value: 60 })
    expect(read('asset', 'depreciation_months', '30')).toEqual({ problem: 'step' })
    expect(read('timeSetting', 'work_days', '40')).toEqual({ problem: 'range' })
    expect(read('timeSetting', 'hours_per_day', '7.5')).toEqual({ value: 7.5 })
    expect(read('supply', 'portions', '2.5')).toEqual({ problem: 'number' })
  })

  it('cleans phones and emails', () => {
    expect(read('patient', 'phone', '(55) 1234-5678')).toEqual({ value: '5512345678' })
    expect(read('patient', 'phone', '55, 12 34, 56, 78.')).toEqual({ value: '5512345678' })
    expect(read('patient', 'phone', '1234')).toEqual({ problem: 'phone' })
    expect(read('patient', 'email', 'Ana@Ejemplo.com ')).toEqual({ value: 'ana@ejemplo.com' })
    expect(read('patient', 'email', 'Ana López arroba ejemplo punto com.')).toEqual({ value: 'analopez@ejemplo.com' })
    expect(read('patient', 'email', 'ana guion bajo 5 arroba ejemplo punto com punto mx')).toEqual({ value: 'ana_5@ejemplo.com.mx' })
    expect(read('patient', 'email', 'punto.dental@ejemplo.com')).toEqual({ value: 'punto.dental@ejemplo.com' })
    expect(read('patient', 'email', 'ana arroba ejemplo')).toEqual({ problem: 'email' })
  })

  it('keeps any other text as it is', () => {
    expect(read('patient', 'notes', '  Alergia a penicilina ')).toEqual({ value: 'Alergia a penicilina' })
    expect(read('patient', 'notes', '   ')).toEqual({ problem: 'empty' })
  })
})

describe('needsReading', () => {
  const needs = (entity: EntityType, name: string, said: string) => needsReading(field(entity, name), said)

  it('takes plain values as they are, without asking the model', () => {
    expect(needs('patient', 'first_name', 'Rosa María')).toBe(false)
    expect(needs('patient', 'notes', 'Alergia a la penicilina y al látex desde niña')).toBe(false)
    expect(needs('expense', 'vendor', 'Depósito Dental del Norte')).toBe(false)
  })

  it('asks the model to read sentences, questions and wishes to skip', () => {
    for (const said of ['Se llama Rosa', 'No tengo', 'no lo sé', 'pasar', '¿qué escribo aquí?', 'ninguno']) {
      expect(needs('patient', 'last_name', said)).toBe(true)
    }
    expect(needs('patient', 'first_name', 'pues mira le decimos Rosita')).toBe(true)
  })

  it('tidies names and leaves sentences alone', () => {
    expect(tidyText(field('patient', 'first_name'), 'rosa maría.')).toBe('Rosa María')
    expect(tidyText(field('patient', 'last_name'), 'de la O')).toBe('de la O')
    expect(tidyText(field('patient', 'notes'), 'alergia a penicilina.')).toBe('alergia a penicilina.')
  })
})

describe('matchRecords', () => {
  const people = ['Ana Pérez', 'Ana López', 'José Luis Núñez'].map((label, index) => ({ id: String(index), label }))
  const names = (said: string, list = people) => matchRecords(said, list).map((record) => record.label)

  it('finds a person by their name, with or without accents, inside a sentence', () => {
    expect(names('ana perez')).toEqual(['Ana Pérez'])
    expect(names('Es para Ana López, por favor')).toEqual(['Ana López'])
    expect(names('nunez')).toEqual(['José Luis Núñez'])
  })

  it('returns every match so the person can tell them apart, and nobody else', () => {
    expect(names('Ana')).toEqual(['Ana Pérez', 'Ana López'])
    expect(names('Beto')).toEqual([])
    expect(names('ana núñez')).toEqual([])
    expect(names('¿?')).toEqual([])
  })

  it('prefers the longest name and finds a subcategory by its own name', () => {
    const services = ['Limpieza', 'Limpieza profunda'].map((label) => ({ id: label, label }))
    expect(names('una limpieza profunda', services)).toEqual(['Limpieza profunda'])
    expect(names('limpieza', services)).toEqual(['Limpieza'])
    const categories = ['Servicios', 'Servicios / Electricidad'].map((label) => ({ id: label, label }))
    expect(names('electricidad', categories)).toEqual(['Servicios / Electricidad'])
  })
})
