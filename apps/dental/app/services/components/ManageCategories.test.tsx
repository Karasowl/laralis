import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ManageCategories } from './ManageCategories'

const language = vi.hoisted(() => ({ now: 'es' }))
vi.mock('next-intl', () => {
  const ENGLISH: Record<string, string> = { 'assets.categories.furniture': 'Furniture' }
  const translators = new Map<string, unknown>()
  const useTranslations = (section?: string) => {
    const full = (key: string) => (section ? `${section}.${key}` : key)
    if (!translators.has(`${section}`)) {
      translators.set(`${section}`, Object.assign((key: string) => ENGLISH[full(key)] ?? key, { has: (key: string) => full(key) in ENGLISH }))
    }
    return translators.get(`${section}`)
  }
  return { useTranslations, useLocale: () => language.now }
})
const list = vi.hoisted(() => ({
  categories: [
    { id: 'shared', name: 'furniture', display_name: 'Mobiliario', is_system: true, clinic_id: null },
    { id: 'mine', name: 'radiologia', display_name: 'Radiolojia', is_system: false, clinic_id: 'a' },
  ],
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deleteCategory: vi.fn(),
}))
vi.mock('@/hooks/use-categories', () => ({ useCategories: () => list }))
Element.prototype.scrollIntoView = vi.fn()

const onMoved = vi.fn()
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const open = () => {
  render(<ManageCategories type="assets" disabled={false} onMoved={onMoved} />)
  press('services.manage_categories')
}

beforeEach(() => {
  vi.clearAllMocks()
  language.now = 'es'
})

it.each([[true, 1], [false, 0]])('reads again what was in a category after correcting its name, when it was saved: %s', async (saved, times) => {
  list.updateCategory.mockResolvedValue(saved)
  open()
  press('edit: Radiolojia')
  fireEvent.change(screen.getByLabelText('edit: Radiolojia', { selector: 'input' }), { target: { value: 'Radiología' } })
  await act(async () => press('update'))
  expect(list.updateCategory.mock.calls).toEqual([['mine', 'Radiología']])
  expect(onMoved).toHaveBeenCalledTimes(times)
})

it('reads it again too when the category is deleted', async () => {
  list.deleteCategory.mockResolvedValue(true)
  open()
  press('delete: Radiolojia')
  await act(async () => press('delete'))
  await waitFor(() => expect(list.deleteCategory.mock.calls).toEqual([['mine']]))
  expect(onMoved).toHaveBeenCalledTimes(1)
})

it.each([['es', 'Mobiliario'], ['en', 'Furniture']])('shows the ones that come with Laralis in the language of the person: %s', (locale, name) => {
  language.now = locale
  open()
  screen.getByText(name)
  expect(screen.queryByRole('button', { name: `edit: ${name}` })).toBeNull()
  screen.getByRole('button', { name: 'edit: Radiolojia' })
})
