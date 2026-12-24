import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

const create = vi.fn()
const rename = vi.fn()
const remove = vi.fn()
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
const oldName = () => screen.getByLabelText('edit: Ortodoncia infantil') as HTMLInputElement

it('takes the keyboard from the page behind', async () => {
  render(modal())
  await waitFor(() => expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true))
})

it('says that the categories could not be read, instead of looking as if there were none', () => {
  const retry = vi.fn()
  const window = (loadFailed: boolean) => (
    <CategoryModal
      open
      onOpenChange={onOpenChange}
      categories={[]}
      loadFailed={loadFailed}
      onRetry={retry}
      onCreateCategory={create}
      onUpdateCategory={rename}
      onDeleteCategory={remove}
    />
  )
  const { rerender } = render(window(true))
  screen.getByText('categories_error')
  press('retry')
  expect(retry).toHaveBeenCalledTimes(1)
  rerender(window(false))
  expect(screen.queryByText('categories_error')).toBeNull()
})

describe('new category', () => {
  it('is saved with the name that was typed', async () => {
    render(modal())
    type(newName(), '  Implantología ')
    press('addCategory')
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(create.mock.calls).toEqual([['Implantología']])
  })

  it.each([['', 'categories.errors.name'], ['a'.repeat(101), 'categories.errors.name_long']])(
    'explains next to the field why "%.3s" does not work',
    async (name, message) => {
      render(modal())
      type(newName(), name)
      press('addCategory')
      expect(await screen.findByText(message)).not.toBeNull()
      expect(create).not.toHaveBeenCalled()
    }
  )

  it('keeps the name when it could not be saved, and forgets it when it was cancelled', async () => {
    create.mockResolvedValue(false)
    const { rerender } = render(modal())
    type(newName(), 'Implantología')
    press('addCategory')
    await waitFor(() => expect(create).toHaveBeenCalled())
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(newName().value).toBe('Implantología')
    rerender(modal(false))
    rerender(modal())
    expect(newName().value).toBe('')
  })
})

describe('existing category', () => {
  it('leaves alone the ones that come with Laralis', () => {
    render(modal())
    expect(screen.getByText('category_default')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'edit: Otros' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'delete: Otros' })).toBeNull()
  })

  it('is renamed with Enter, without creating another one', async () => {
    render(modal())
    press('edit: Ortodoncia infantil')
    expect(document.activeElement).toBe(oldName())
    type(oldName(), 'Ortopedia')
    // False when the page cancelled the key, which would have sent the form of the new category
    expect(fireEvent.keyDown(oldName(), { key: 'Enter' })).toBe(false)
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('category_renamed'))
    expect(rename.mock.calls).toEqual([['c2', 'Ortopedia']])
    expect(screen.queryByLabelText('edit: Ortodoncia infantil', { selector: 'input' })).toBeNull()
  })

  it('keeps the new name at hand when it could not be saved', async () => {
    rename.mockResolvedValue(false)
    render(modal())
    press('edit: Ortodoncia infantil')
    type(oldName(), '')
    press('update')
    expect(screen.getByText('categories.errors.name')).not.toBeNull()
    expect(rename).not.toHaveBeenCalled()
    type(oldName(), 'Otros')
    press('update')
    expect(await screen.findByText('category_not_renamed')).not.toBeNull()
    expect(oldName().value).toBe('Otros')
  })

  it('is deleted only after saying where its services go', async () => {
    render(modal())
    press('delete: Ortodoncia infantil')
    expect(remove).not.toHaveBeenCalled()
    const question = screen.getByRole('group', { name: 'category_delete_question Ortodoncia infantil' })
    expect(within(question).getByText('category_delete_moves Otros')).not.toBeNull()
    fireEvent.click(within(question).getByRole('button', { name: 'cancel' }))
    expect(screen.queryByRole('group', { name: /question/ })).toBeNull()

    press('delete: Ortodoncia infantil')
    press('delete')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('category_deleted'))
    expect(remove.mock.calls).toEqual([['c2']])
  })

  it('stays when it could not be deleted', async () => {
    remove.mockResolvedValue(false)
    render(modal())
    press('delete: Ortodoncia infantil')
    press('delete')
    expect(await screen.findByText('category_not_deleted')).not.toBeNull()
    expect(toast.success).not.toHaveBeenCalled()
  })
})
