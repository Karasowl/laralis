import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { CategorySelect } from './category-select'

const TEXTS: Record<string, Record<string, string>> = {
  en: { 'services.categories.cirugia': 'Surgery', 'fixedCosts.categories.rent': 'Rent' },
  es: { 'services.categories.cirugia': 'Cirugía', 'fixedCosts.categories.rent': 'Renta' },
}
const language = vi.hoisted(() => ({ now: 'es' }))
vi.mock('next-intl', () => {
  const translators = new Map<string, unknown>()
  const useTranslations = (section?: string) => {
    const id = `${language.now}:${section}`
    const full = (key: string) => (section ? `${section}.${key}` : key)
    if (!translators.has(id)) {
      const texts = TEXTS[language.now]
      translators.set(id, Object.assign((key: string) => texts[full(key)] ?? full(key), { has: (key: string) => full(key) in texts }))
    }
    return translators.get(id)
  }
  return { useTranslations, useLocale: () => language.now }
})
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1' } }) }))

const surgery = { id: '1', name: 'cirugia', display_name: 'Cirugía', is_system: true, clinic_id: null }
const own = { id: '2', name: 'laser', display_name: 'Láser', is_system: false, clinic_id: 'c1' }
const rent = { id: '3', name: 'rent', display_name: 'Alquiler', is_system: true, clinic_id: null }

/** What the API has, and how it answers each new category */
let rows: object[] | null
let create: () => Promise<Response>
const answer = (body: object, status = 200) => new Response(JSON.stringify(body), { status })

beforeEach(() => {
  language.now = 'es'
  rows = [surgery, own]
  create = async () => answer({ data: { ...own, id: '9', name: 'estetica', display_name: 'Estética' } })
  vi.clearAllMocks()
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Element.prototype.scrollIntoView = () => {}
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === 'POST' ? create() : rows ? answer({ data: rows }) : answer({ error: 'broken' }, 500)))
})
afterEach(() => vi.unstubAllGlobals())

const onValueChange = vi.fn()
const open = async (props: Partial<Parameters<typeof CategorySelect>[0]> = {}) => {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>
      <CategorySelect type="services" onValueChange={onValueChange} {...props} />
    </SWRConfig>
  )
  return screen.findByRole('combobox')
}
const names = () => screen.getAllByRole('option').map((option) => option.textContent)

describe('the names of the categories', () => {
  it('are in the language of the person, and the stored one is what gets saved', async () => {
    language.now = 'en'
    fireEvent.click(await open({ value: 'Cirugía' }))
    expect(names()).toEqual(['Surgery', 'Láser'])

    fireEvent.click(screen.getByRole('option', { name: 'Surgery' }))
    expect(onValueChange).toHaveBeenCalledWith('Cirugía')
  })

  it('say once which field it is and what it has', async () => {
    const field = await open({ value: 'Láser', placeholder: 'Láser' })
    expect(field.getAttribute('aria-label')).toBe('fields.category: Láser')
  })

  it('are found for an older record that keeps the code', async () => {
    rows = [rent]
    const field = await open({ type: 'fixed_costs', value: 'rent' })
    expect(field.textContent).toBe('Alquiler')
    fireEvent.click(field)
    expect(names()).toEqual(['Alquiler'])
  })

  it('stay on screen when the category is no longer in the list', async () => {
    expect((await open({ value: 'Implantes' })).textContent).toBe('Implantes')
  })
})

it('a list that did not load can be asked for again, without losing the keyboard', async () => {
  rows = null
  const field = await open()
  const retry = await screen.findByRole('button', { name: 'common.retry' })
  retry.focus()
  rows = [surgery]
  await act(async () => { fireEvent.click(retry) })

  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  expect(document.activeElement).toBe(field)
  fireEvent.click(field)
  expect(names()).toEqual(['Cirugía'])
})

describe('a new category', () => {
  const writeNew = async (name: string) => {
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.click(screen.getByRole('button', { name: 'categories.createNew' }))
    fireEvent.change(await screen.findByLabelText(/categoryName/), { target: { value: name } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'common.create' })) })
  }

  it('is chosen when it arrives', async () => {
    await open()
    await writeNew('Estética')
    expect(onValueChange).toHaveBeenCalledWith('Estética')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each([
    ['does not take the place of the one that was chosen', 'Láser', 0],
    ['fills the field that is still empty', undefined, 1],
  ])('that arrives after closing its window %s', async (_name, value, choices) => {
    let arrive = () => {}
    const made = await create()
    create = () => new Promise((resolve) => { arrive = () => resolve(made) })
    await open({ value })
    await writeNew('Estética')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await act(async () => arrive())

    expect(onValueChange).toHaveBeenCalledTimes(choices)
    expect(toast.success).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('combobox'))
    expect(names()).toContain('Estética')
  })

  it('says why it was not created', async () => {
    create = async () => answer({ error: 'Ya existe la categoría Estética' }, 409)
    await open()
    await writeNew('Estética')
    expect(toast.error).toHaveBeenCalledWith('Ya existe la categoría Estética')
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})
