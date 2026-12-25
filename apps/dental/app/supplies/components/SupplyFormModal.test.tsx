import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Supply } from '@/lib/types'
import { SupplyFormModal } from './SupplyFormModal'

vi.mock('next-intl', () => {
  const t = Object.assign((key: string) => key, { has: () => true })
  return { useTranslations: () => t, useLocale: () => 'es' }
})

// The browser of the tests does not have it
Element.prototype.scrollIntoView = vi.fn()

const gloves = {
  id: 'gloves', clinic_id: 'norte', name: 'Guantes', category: 'insumo', presentation: 'caja 100',
  price_cents: 18990, portions: 100, stock_quantity: 40, min_stock_alert: 5,
} as Supply
const categories = {
  rows: [], shownRows: [], usual: 'insumo', nameOf: (stored: string) => stored,
  optionsFor: (stored: string) => [{ value: stored, label: stored }],
  failed: false, retry: vi.fn(),
  createCategory: async () => true, updateCategory: async () => true, deleteCategory: async () => true,
}
const onClose = vi.fn()
const onSave = vi.fn()

function openForm(supply: Supply | null, canManageCategories = false, failed = false) {
  const form = (props: { open: boolean; supply: Supply | null }) => (
    <SupplyFormModal
      {...props}
      categories={{ ...categories, failed }}
      canManageCategories={canManageCategories}
      onClose={onClose}
      onSave={onSave}
      onCategoriesMoved={() => {}}
    />
  )
  const { rerender } = render(form({ open: true, supply }))
  return { show: (next: { open: boolean; supply: Supply | null }) => rerender(form(next)) }
}
const field = (label: string) => screen.getByLabelText(new RegExp(label)) as HTMLInputElement
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'supplies.form.save' }))

beforeEach(() => {
  onClose.mockReset()
  onSave.mockReset().mockResolvedValue(true)
})

describe('SupplyFormModal', () => {
  it('sends only what the person changed, so a purchase or another device that moved the rest is respected', async () => {
    openForm(gloves)
    type('form.price', '200')
    save()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls.map(([changes]) => changes)).toEqual([{ price_pesos: 200 }])
    type('inventory.stockQuantity', '0')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
    expect(onSave.mock.calls[1][0]).toEqual({ price_pesos: 200, stock_quantity: 0 })
  })

  it('leaves the stock empty while nobody has counted it, so a zero is only stored when somebody writes it', async () => {
    const { show } = openForm(null)
    type('form.name', 'Eyector')
    type('form.presentation', 'Bolsa')
    type('form.price', '85')
    type('form.portions', '50')
    expect([field('inventory.stockQuantity').value, field('inventory.stockQuantity').placeholder]).toEqual(['', 'supplies.inventory.notCounted'])
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0].stock_quantity).toBeUndefined()

    show({ open: false, supply: null })
    show({ open: true, supply: { ...gloves, stock_quantity: 0 } })
    expect(field('inventory.stockQuantity').value).toBe('')
    type('form.price', '200')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
    expect(onSave.mock.calls[1][0]).toEqual({ price_pesos: 200 })
    type('inventory.stockQuantity', '0')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(3))
    expect(onSave.mock.calls[2][0]).toEqual({ price_pesos: 200, stock_quantity: 0 })
  })

  it('completes a supply that was stored without portions, which the recipes count as $0, and without category', async () => {
    openForm({ ...gloves, portions: null, category: null } as unknown as Supply)
    type('form.price', '200')
    save()
    await waitFor(() => screen.getByText('supplies.errors.portions'))
    expect(onSave).not.toHaveBeenCalled()
    type('form.portions', '100')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0]).toEqual({ price_pesos: 200, portions: 100, category: 'insumo' })
  })

  it('asks how many portions a new supply holds, because one that nobody chose would give a wrong cost', async () => {
    openForm(null)
    expect(field('form.portions').value).toBe('')
    type('form.name', 'Eyector')
    type('form.presentation', 'Bolsa')
    type('form.price', '85')
    save()
    await waitFor(() => screen.getByText('supplies.errors.portions'))
    expect(onSave).not.toHaveBeenCalled()
    type('form.portions', '50')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0]).toMatchObject({ price_pesos: 85, portions: 50 })
  })

  it('says what was paid last only while it is another price, and never changes it by itself', () => {
    const lastPaid = /supplies\.form\.lastPurchaseHelp/
    openForm({ ...gloves, last_purchase_price_cents: 45000 } as Supply)
    screen.getByText(lastPaid)
    expect(field('form.price').value).toBe('189.9')
    type('form.price', '450')
    expect(screen.queryByText(lastPaid)).toBeNull()
  })

  it.each([
    ['nobody bought it yet', gloves],
    ['the last one cost the same', { ...gloves, last_purchase_price_cents: 18990 }],
  ])('says nothing about the last purchase when %s', (_when, supply) => {
    openForm(supply as Supply)
    screen.getByText('supplies.form.priceHelp')
  })

  it('stays open when it was not saved, and saves again with the same id', async () => {
    onSave.mockResolvedValue(false)
    openForm(null)
    type('form.name', 'Eyector')
    type('form.presentation', 'Bolsa')
    type('form.price', '85')
    type('form.portions', '50')
    for (const times of [1, 2]) {
      save()
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(times))
      await waitFor(() => expect((screen.getByRole('button', { name: 'supplies.form.save' }) as HTMLButtonElement).disabled).toBe(false))
    }
    expect(onClose).not.toHaveBeenCalled()
    const [first, second] = onSave.mock.calls.map(([, id]) => id)
    expect(first).toMatch(/^[0-9a-f-]{36}$/)
    expect(second).toBe(first)
  })

  it.each([[true, 'Endodoncia'], [false, 'insumo']])('chooses the category created from the form when it was stored: %s', async (stored, chosen) => {
    vi.spyOn(categories, 'createCategory').mockResolvedValue(stored)
    openForm(gloves, true)
    fireEvent.click(screen.getByText('services.manage_categories'))
    type('categoryName', ' Endodoncia ')
    fireEvent.click(screen.getByRole('button', { name: 'addCategory' }))
    await waitFor(() => expect(categories.createCategory).toHaveBeenCalledWith('Endodoncia'))
    type('form.price', '200')
    fireEvent.click(screen.getByRole('button', { name: 'supplies.form.save', hidden: true }))
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(onSave.mock.calls[0][0]).toEqual({ price_pesos: 200, ...(stored && { category: chosen }) })
  })

  describe('while a category is still being saved, and the person goes on with another supply', () => {
    const latex = { id: 'latex', clinic_id: 'norte', name: 'latex', display_name: 'Látex' }
    const lists = [categories.rows, categories.shownRows] as object[][]
    let arrive: (saved: boolean) => void = () => {}
    const waiting = () => new Promise<boolean>((resolve) => { arrive = resolve })
    const closeWindow = async () => {
      fireEvent.keyDown(screen.getByLabelText('categoryName'), { key: 'Escape' })
      await waitFor(() => expect(screen.queryByLabelText('categoryName')).toBeNull())
    }
    const savedAfterwards = async () => {
      await act(async () => arrive(true))
      type('form.price', '200')
      save()
      await waitFor(() => expect(onSave).toHaveBeenCalled())
      return onSave.mock.calls[0][0]
    }

    beforeEach(() => lists.forEach((rows) => rows.push(latex)))
    afterEach(() => lists.forEach((rows) => rows.pop()))

    it('a new one does not take the place of the category of the other supply', async () => {
      vi.spyOn(categories, 'createCategory').mockImplementation(waiting)
      const { show } = openForm(gloves, true)
      fireEvent.click(screen.getByText('services.manage_categories'))
      type('categoryName', 'Endodoncia')
      fireEvent.click(screen.getByRole('button', { name: 'addCategory' }))
      await waitFor(() => expect(categories.createCategory).toHaveBeenCalled())
      await closeWindow()
      show({ open: false, supply: gloves })
      show({ open: true, supply: { ...gloves, id: 'masks', category: 'Bioseguridad' } })
      expect(await savedAfterwards()).toEqual({ price_pesos: 200 })
    })

    it.each([
      ['stays with its own category', 'Bioseguridad', { price_pesos: 200 }],
      ['takes the new name when it had the old one', 'Látex', { price_pesos: 200, category: 'Nitrilo' }],
    ])('and one is renamed, the other supply %s', async (_name, category, sent) => {
      vi.spyOn(categories, 'updateCategory').mockImplementation(waiting)
      const { show } = openForm({ ...gloves, category: 'Látex' }, true)
      fireEvent.click(screen.getByText('services.manage_categories'))
      fireEvent.click(screen.getByRole('button', { name: 'edit: Látex' }))
      fireEvent.change(screen.getByLabelText('edit: Látex', { selector: 'input' }), { target: { value: 'Nitrilo' } })
      fireEvent.click(screen.getByRole('button', { name: 'update' }))
      await waitFor(() => expect(categories.updateCategory).toHaveBeenCalled())
      await closeWindow()
      show({ open: false, supply: gloves })
      show({ open: true, supply: { ...gloves, id: 'masks', category } })
      expect(await savedAfterwards()).toEqual(sent)
    })
  })

  it('says that the categories could not be read, in the form and in their window, and reads them again', () => {
    openForm(gloves, true, true)
    screen.getByText('services.categories_error')
    fireEvent.click(screen.getByRole('button', { name: 'retry' }))
    expect(categories.retry).toHaveBeenCalledTimes(1)
    // The notice goes away while it is read again, and the keyboard would go back to the start of the window
    expect(document.activeElement).toBe(field('form.category'))
    fireEvent.click(screen.getByText('services.manage_categories'))
    screen.getByText('categories_error')
    fireEvent.click(screen.getByRole('button', { name: 'retry' }))
    expect(categories.retry).toHaveBeenCalledTimes(2)
  })

  it('does not close the next form when a slow save of the previous one ends', async () => {
    let finish: (saved: boolean) => void = () => {}
    onSave.mockImplementation(() => new Promise<boolean>((resolve) => { finish = resolve }))
    const { show } = openForm(null)
    type('form.name', 'Eyector')
    type('form.presentation', 'Bolsa')
    type('form.price', '85')
    type('form.portions', '50')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    show({ open: false, supply: null })
    show({ open: true, supply: gloves })
    type('form.presentation', 'caja 200')
    await act(async () => finish(true))
    expect(onClose).not.toHaveBeenCalled()
    expect(field('form.presentation').value).toBe('caja 200')
  })
})
