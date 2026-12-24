import { describe, expect, it, vi } from 'vitest'

vi.mock('../snapshot/sources', () => ({
  loadCategories: async () => [
    { id: 'c1', entity_type: 'expense', name: 'servicios', display_name: 'Servicios' },
    { id: 'c2', entity_type: 'expense', name: 'electricidad', display_name: 'Electricidad', parent_id: 'c1' },
    { id: 'c3', entity_type: 'expense', name: 'viejos', display_name: 'Viejos', is_active: false },
    { id: 'c4', entity_type: 'supply', name: 'insumo', display_name: 'Insumo Médico' },
  ],
}))

import type { ClinicDataLoader } from '../data-tools'
import { readEntry, type EntryReader } from './read'

const PEOPLE = [{ id: 'p1', full_name: 'Ana Pérez' }, { id: 'p2', full_name: 'Ana López' }]

function reader(reply: unknown = null, allowed = true) {
  const ask = vi.fn(async (_messages: Parameters<EntryReader['ask']>[0]) => (typeof reply === 'string' ? reply : JSON.stringify(reply)))
  const loader = { clinicId: 'c', canRead: async () => allowed, load: async () => ({ rows: PEOPLE }) } as unknown as ClinicDataLoader
  const labels: Record<string, string> = { female: 'Femenino', male: 'Masculino', other: 'Otro' }
  return { ask, loader, today: '2026-12-23', language: 'Spanish', record: 'Paciente', hint: () => 'Ayuda del campo', label: (field: string, option?: string) => (option ? labels[option] : field) }
}
const prompt = (ask: ReturnType<typeof reader>['ask']) => String(ask.mock.calls[0][0][0].content)

describe('readEntry', () => {
  it('does not ask the model when the answer is clear', async () => {
    const context = reader()
    expect(await readEntry('expense', 'amount_cents', '$500', context)).toMatchObject({ value: 50_000 })
    expect(await readEntry('patient', 'first_name', 'rosa', context)).toMatchObject({ value: 'Rosa' })
    expect(await readEntry('expense', 'category', 'electricidad', context)).toEqual({
      value: 'Servicios',
      label: 'Servicios / Electricidad',
      detail: { category_id: 'c1', subcategory: 'Electricidad' },
    })
    expect(context.ask).not.toHaveBeenCalled()
  })

  it('lets the model choose a category by its meaning, only among those of the clinic', async () => {
    const context = reader({ intent: 'value', value: 'Servicios / Electricidad' })
    expect(await readEntry('expense', 'category', 'fue por la luz', context)).toMatchObject({ label: 'Servicios / Electricidad' })
    expect(prompt(context.ask)).toContain('Servicios, Servicios / Electricidad.')
    expect(prompt(context.ask)).not.toContain('Viejos')

    const invented = reader({ intent: 'value', value: 'Luz y fuerza' })
    expect(await readEntry('expense', 'category', 'fue por la luz', invented)).toMatchObject({ value: null, problem: 'notFound', options: ['Servicios'] })
  })

  it('never sends the names of the patients to the model', async () => {
    const context = reader({ intent: 'value', value: 'Ana' })
    const answer = await readEntry('treatment', 'patient_id', 'es para la señora Ana', context)
    expect(answer).toMatchObject({ value: null, problem: 'ambiguous', options: ['Ana Pérez', 'Ana López'] })
    expect(prompt(context.ask)).not.toContain('Ana')
  })

  it('finds nobody when the person may not see the patients', async () => {
    const context = reader({ intent: 'value', value: 'Ana Pérez' }, false)
    expect(await readEntry('treatment', 'patient_id', 'Ana Pérez', context)).toMatchObject({ value: null, problem: 'notFound', options: [] })
  })

  it('leaves optional fields empty when they are skipped, and insists on the required ones', async () => {
    const context = reader({ intent: 'skip', value: null })
    expect(await readEntry('patient', 'email', 'no tiene', context)).toEqual({ value: null })
    expect(await readEntry('patient', 'last_name', 'no lo sé', context)).toEqual({ value: null, problem: 'required' })
  })

  it('explains what to write, also when the model answers anything else', async () => {
    const help = reader({ intent: 'help', value: null, message: 'Escribe su correo.' })
    expect(await readEntry('patient', 'email', '¿qué pongo?', help)).toMatchObject({ value: null, message: 'Escribe su correo.' })
    expect(await readEntry('patient', 'notes', '¿qué pongo?', reader('no es json'))).toMatchObject({ value: null, problem: 'help' })
  })

  it('checks what the model read with the same rules', async () => {
    const context = reader({ intent: 'value', value: '1990-02-31' })
    expect(await readEntry('patient', 'birth_date', 'el 31 de febrero del 90', context)).toEqual({ value: null, problem: 'date', options: undefined })
  })
})
