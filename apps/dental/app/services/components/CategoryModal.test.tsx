import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CategoryModal } from './CategoryModal'

const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('sonner', () => ({ toast }))
vi.mock('next-intl', () => {
  const t = Object.assign(
    (key: string, values?: Record<string, unknown>) => [key, ...Object.values(values ?? {})].join(' '),
    { has: () => true }
  )
  return { useTranslations: () => t }
})

const others = { id: 'c1', code: 'otros', name: 'otros', display_name: 'Otros', is_system: true, clinic_id: null }
const braces = { id: 'c2', name: 'ortodoncia_infantil', display_name: 'Ortodoncia infantil', is_system: false, clinic_id: 'k1' }

const create = vi.fn(async (_name: string) => true)
const rename = vi.fn(async (_id: string, _name: string) => true)
const remove = vi.fn(async (_id: string) => true)
const onOpenChange = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  for (const save of [create, rename, remove]) save.mockResolvedValue(true)
})

const modal = (open = true) => (
  <CategoryModal
    open={open}
    onOpenChange={onOpenChange}
    categories={[others, braces]}
    onCreateCategory={create}
    onUpdateCategory={rename}
    onDeleteCategory={remove}
  />
)
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const newName = () => screen.getByLabelText('categoryName') as HTMLInputElement
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } })

describe('new category', () => {
  it('is saved with the name that was typed', async () => {
    render(modal())
    type(newName(), 'Implantología')
    press('addCategory')
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(create.mock.calls).toEqual([['Implantología']])
  })
})
