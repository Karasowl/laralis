import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FormModal } from '@/components/ui/form-modal'
import { CategoryModal } from './CategoryModal'

const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('sonner', () => ({ toast }))
vi.mock('next-intl', () => {
  // Any text is its key, except the category that comes with Laralis
  const t = Object.assign(
    (key: string, values?: Record<string, unknown>) => [key === 'otros' ? 'Other' : key, ...Object.values(values ?? {})].join(' '),
    { has: () => true }
  )
  return { useTranslations: () => t }
})

// The browser of the tests does not have it
Element.prototype.scrollIntoView = vi.fn()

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
      type(newName(), 'Implantología')
      expect(screen.queryByText(message)).toBeNull()
    }
  )

  it('is not saved with a name that the list already shows in the language of the person', () => {
    render(modal())
    type(newName(), ' OTHER')
    press('addCategory')
    expect(toast.error).toHaveBeenCalledWith('categories.errors.duplicate Other')
    expect(create).not.toHaveBeenCalled()
    expect(newName().value).toBe(' OTHER')
  })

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

describe('a new category that is still being saved when its window closes', () => {
  const onCreated = vi.fn()
  const window = (open: boolean) => (
    <CategoryModal
      open={open}
      onOpenChange={onOpenChange}
      categories={[others]}
      onCreateCategory={create}
      onCreated={onCreated}
      onUpdateCategory={rename}
      onDeleteCategory={remove}
    />
  )
  let arrive: (saved: boolean) => void = () => {}

  beforeEach(() => {
    create.mockImplementation(() => new Promise<boolean>((resolve) => { arrive = resolve }))
  })

  it('is chosen, and closes the window, when the person waited for it', async () => {
    render(window(true))
    type(newName(), ' Implantología ')
    press('addCategory')
    await act(async () => arrive(true))
    expect(onCreated.mock.calls).toEqual([['Implantología']])
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('does not touch what the person is doing now, not even the same window open again', async () => {
    const { rerender } = render(window(true))
    type(newName(), 'Implantología')
    press('addCategory')
    await waitFor(() => expect(create).toHaveBeenCalled())
    rerender(window(false))
    rerender(window(true))
    type(newName(), 'Láser')
    await act(async () => arrive(true))
    expect([onCreated.mock.calls.length, onOpenChange.mock.calls.length, newName().value]).toEqual([0, 0, 'Láser'])
  })
})

describe('existing category', () => {
  it('leaves alone the ones that come with Laralis', () => {
    render(modal())
    expect(screen.getByText('Other')).not.toBeNull()
    expect(screen.getByText('category_default')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'edit: Other' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'delete: Other' })).toBeNull()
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
    expect(screen.queryByText('categories.errors.name')).toBeNull()
    press('update')
    expect(await screen.findByText('category_not_renamed')).not.toBeNull()
    expect(oldName().value).toBe('Otros')
  })

  it('does not take the name of another one, and can keep its own', async () => {
    render(modal())
    press('edit: Ortodoncia infantil')
    type(oldName(), 'other')
    press('update')
    expect(await screen.findByText('category_not_renamed')).not.toBeNull()
    expect(toast.error).toHaveBeenCalledWith('categories.errors.duplicate Other')
    expect(rename).not.toHaveBeenCalled()
    type(oldName(), 'Ortodoncia Infantil')
    press('update')
    await waitFor(() => expect(rename.mock.calls).toEqual([['c2', 'Ortodoncia Infantil']]))
  })

  it('is deleted only after saying where its services go', async () => {
    render(modal())
    press('delete: Ortodoncia infantil')
    expect(remove).not.toHaveBeenCalled()
    const question = screen.getByRole('group', { name: 'category_delete_question Ortodoncia infantil' })
    expect(within(question).getByText('category_delete_moves Other')).not.toBeNull()
    fireEvent.click(within(question).getByRole('button', { name: 'cancel' }))
    expect(screen.queryByRole('group', { name: /question/ })).toBeNull()

    press('delete: Ortodoncia infantil')
    press('delete')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('category_deleted'))
    expect(remove.mock.calls).toEqual([['c2']])
  })

  it('is not deleted by the second tap of a double tap, because the question opens under the finger', async () => {
    const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }), { detail: 1 })
    render(modal())
    tap('delete: Ortodoncia infantil')
    tap('delete')
    expect(remove).not.toHaveBeenCalled()
    screen.getByRole('group', { name: 'category_delete_question Ortodoncia infantil' })

    vi.setSystemTime(Date.now() + 1000)
    tap('delete')
    await waitFor(() => expect(remove.mock.calls).toEqual([['c2']]))
    vi.useRealTimers()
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

describe('keyboard in the list of categories', () => {
  const kids = { id: 'c3', name: 'odontopediatria', display_name: 'Odontopediatría', is_system: false, clinic_id: 'k1' }
  const button = (name: string) => screen.getByRole('button', { name })
  const focused = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent
  // The window takes the keyboard a moment after it opens
  const ready = () =>
    waitFor(() => expect(newName().closest('[role="dialog"]')?.contains(document.activeElement)).toBe(true))
  /** The answer of a change arrives when the test says so. */
  const slow = (change: typeof rename) => {
    let answer: (saved: boolean) => void = () => {}
    change.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    return (saved: boolean) => act(async () => answer(saved))
  }
  /** Like over the form of a supply: a deleted category leaves both windows, and its answer arrives after. */
  const OverForm = ({ rows, open }: { rows: Array<typeof braces | typeof others>; open: boolean }) => {
    const [categories, setCategories] = useState(rows)
    const drop = async (gone: string) => {
      setCategories((all) => all.filter(({ id }) => id !== gone))
      await new Promise((resolve) => setTimeout(resolve))
      return true
    }
    return (
      <>
        <FormModal open onOpenChange={vi.fn()} title="behind" onSubmit={vi.fn()}>
          <select>{categories.map(({ id }) => <option key={id}>{id}</option>)}</select>
        </FormModal>
        <CategoryModal
          open={open}
          onOpenChange={onOpenChange}
          categories={categories}
          onCreateCategory={create}
          onUpdateCategory={rename}
          onDeleteCategory={drop}
        />
      </>
    )
  }
  const deleteBraces = async (rows: Array<typeof braces | typeof others>) => {
    const { rerender } = render(<OverForm rows={rows} open={false} />)
    rerender(<OverForm rows={rows} open />)
    await ready()
    press('delete: Ortodoncia infantil')
    press('delete')
    await waitFor(() => expect(screen.queryByText('Ortodoncia infantil')).toBeNull())
  }

  it('stays in the name while it is saved and when it is refused, so it is corrected right there', async () => {
    const answer = slow(rename)
    render(modal())
    await ready()
    press('edit: Ortodoncia infantil')
    type(oldName(), 'Otros')
    fireEvent.keyDown(oldName(), { key: 'Enter' })
    // A disabled field drops the keyboard
    expect([oldName().disabled, oldName().readOnly]).toEqual([false, true])
    fireEvent.keyDown(oldName(), { key: 'Enter' })
    press('update')
    press('cancel')
    await answer(false)
    expect(rename).toHaveBeenCalledTimes(1)
    expect([oldName().value, oldName().readOnly]).toEqual(['Otros', false])
    expect(document.activeElement).toBe(oldName())
  })

  it('goes back to the button that was used, saved or cancelled', async () => {
    render(modal())
    await ready()
    press('edit: Ortodoncia infantil')
    press('cancel')
    expect(focused()).toBe('edit: Ortodoncia infantil')

    press('edit: Ortodoncia infantil')
    type(oldName(), 'Ortopedia')
    fireEvent.keyDown(oldName(), { key: 'Enter' })
    await waitFor(() => expect(document.activeElement).toBe(button('edit: Ortodoncia infantil')))

    press('delete: Ortodoncia infantil')
    fireEvent.click(within(screen.getByRole('group', { name: /question/ })).getByRole('button', { name: 'cancel' }))
    expect(focused()).toBe('delete: Ortodoncia infantil')
  })

  it('stays in the button when a category could not be deleted', async () => {
    const answer = slow(remove)
    render(modal())
    await ready()
    press('delete: Ortodoncia infantil')
    button('delete').focus()
    press('delete')
    expect((button('delete') as HTMLButtonElement).disabled).toBe(false)
    press('delete')
    await answer(false)
    expect(remove).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(button('delete'))
  })

  it.each([
    ['the next category', [others, braces, kids]],
    ['the previous one after the last', [others, kids, braces]],
  ])('moves to %s when one is deleted', async (_place, rows) => {
    await deleteBraces(rows)
    await waitFor(() => expect(focused()).toBe('edit: Odontopediatría'))
  })

  it('does not go to the window behind when the last category is deleted', async () => {
    await deleteBraces([others, braces])
    await waitFor(() => expect(document.activeElement?.contains(newName())).toBe(true))
  })
})
