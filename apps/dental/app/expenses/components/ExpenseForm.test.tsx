import type { ComponentProps } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next-intl', () => {
  const t = Object.assign((key: string) => key, { has: () => true })
  return { useTranslations: () => t, useLocale: () => 'es' }
})

import { changedValues } from '@/app/assets/changed-values'
import { expenseFormSchema, type ExpenseFormData, type ExpenseWithRelations } from '@/lib/types/expenses'
import { ExpenseForm } from './ExpenseForm'
import { getDefaultFormValues, mapExpenseToFormValues } from './useExpenseOptions'

// Radix measures its checkboxes and the test browser cannot
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })

const saved = vi.fn()
const OTHER = [{ value: 'Otros', label: 'Otros' }]
const SUPPLIES = [{ value: 'none', label: 'none' }, { value: 'gloves', label: 'Guantes' }]

interface FixtureProps {
  values?: Partial<ExpenseFormData>
  expense?: ExpenseWithRelations
  categories?: typeof OTHER
  campaigns?: typeof OTHER
  failedLists?: ComponentProps<typeof ExpenseForm>['failedLists']
}

function Fixture({ values, expense, categories = OTHER, campaigns = [], failedLists = {} }: FixtureProps) {
  const form = useForm<ExpenseFormData>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: expense ? mapExpenseToFormValues(expense) : { ...getDefaultFormValues(), ...values },
  })
  const save = form.handleSubmit((values) =>
    saved(expense ? changedValues(values, mapExpenseToFormValues(expense), form.getValues()) : values))
  return (
    <form onSubmit={save}>
      <ExpenseForm
        form={form}
        t={(key) => key}
        expense={expense}
        categoryOptions={categories}
        getSubcategoriesForCategory={() => []}
        supplyOptions={SUPPLIES}
        campaignOptions={campaigns}
        fixedCostOptions={[]}
        failedLists={failedLists}
      />
      <button type="submit">save</button>
    </form>
  )
}

const field = (label: string) => screen.getByLabelText(new RegExp(`^${label.replace(/\./g, '\\.')}`)) as HTMLInputElement
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } })
const save = () => fireEvent.click(screen.getByText('save'))
/** Radix keeps a native select beside each list */
const choose = (value: string, offered = value) => {
  const lists = Array.from(document.querySelectorAll('select'))
  fireEvent.change(lists.find((list) => list.querySelector(`option[value="${offered}"]`))!, { target: { value } })
}
const isVariable = () => screen.getByLabelText('fields.is_variable').getAttribute('aria-checked') === 'true'
const expense = (row: Partial<ExpenseWithRelations>) =>
  ({ id: 'e', clinic_id: 'a', expense_date: '2026-12-10', category: 'Otros', amount_cents: 5000, ...row }) as ExpenseWithRelations

describe('ExpenseForm', () => {
  it('renders a recurring expense without an empty Radix Select item', () => {
    expect(() => render(<Fixture values={{ is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 12 }} />)).not.toThrow()
  })

  it('keeps the amount as it was typed and clears its error once it is right', async () => {
    render(<Fixture />)
    save()
    expect(await screen.findByText('expenses.validation.amountPositive')).toBeTruthy()
    type('form.fields.amount', '0.50')
    expect(field('form.fields.amount').value).toBe('0.50')
    await waitFor(() => expect(screen.queryByText('expenses.validation.amountPositive')).toBeNull())
    save()
    await waitFor(() => expect(saved).toHaveBeenCalled())
    expect(saved.mock.lastCall?.[0].amount_pesos).toBe(0.5)
  })

  it.each([
    ['amount', 'amountPositive', ['-5', '0']],
    ['recurrenceDay', 'recurrenceDayInvalid', ['0', '-1', '1.5', '32']],
    ['quantity', 'wholeNumber', ['0', '-1', '1.5']],
    ['assetLife', 'wholeNumber', ['0', '-1', '1.5']],
    ['date', 'dateInvalid', ['1999-12-31', '2100-01-01', '0026-12-10']],
  ])('says next to the field what is wrong, before the browser says it in its own words: %s', async (name, message, wrong) => {
    render(<Fixture values={{
      amount_pesos: 100, is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 10,
      related_supply_id: 'gloves', quantity: 1, create_asset: true, asset_name: 'Autoclave', asset_useful_life_years: 5,
    }} />)
    saved.mockClear()
    const right = field(`form.fields.${name}`).value
    for (const value of wrong) {
      type(`form.fields.${name}`, value)
      save()
      expect(await screen.findByText(`expenses.validation.${message}`)).toBeTruthy()
      type(`form.fields.${name}`, right)
      await waitFor(() => expect(screen.queryByText(`expenses.validation.${message}`)).toBeNull())
    }
    expect(saved).not.toHaveBeenCalled()
  })

  it('edits only what the person changed, and the whole repetition when it starts or stops', async () => {
    const repetition = { is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 10 } as const
    const stop = { is_recurring: false, recurrence_interval: undefined, recurrence_day: undefined }
    for (const [row, changes] of [[{}, repetition], [repetition, stop]] as const) {
      saved.mockClear()
      const { unmount } = render(<Fixture expense={expense(row)} />)
      type('form.fields.vendor', 'Telmex')
      save()
      await waitFor(() => expect(saved.mock.lastCall?.[0]).toEqual({ vendor: 'Telmex' }))
      fireEvent.click(screen.getByLabelText('form.fields.isRecurring'))
      save()
      await waitFor(() => expect(Object.keys(saved.mock.lastCall?.[0]).sort()).toEqual([...Object.keys(changes), 'vendor'].sort()))
      expect(saved.mock.lastCall?.[0]).toEqual({ ...changes, vendor: 'Telmex' })
      unmount()
    }
  })

  it('says that a new amount also corrects the first month of a recurring expense', () => {
    const NOTICE = 'form.fields.repeatedAmountNotice'
    const rent = { is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 1, amount_cents: 1850000 } as const
    const { unmount } = render(<Fixture expense={expense(rent)} />)
    expect(screen.queryByText(NOTICE)).toBeNull()
    type('form.fields.amount', '19500')
    expect(screen.getByText(NOTICE)).toBeTruthy()
    // The same amount, or nothing yet, changes no month
    for (const amount of ['18500.00', '']) {
      type('form.fields.amount', amount)
      expect(screen.queryByText(NOTICE)).toBeNull()
    }
    // Without the repetition it is an expense like any other
    type('form.fields.amount', '19500')
    fireEvent.click(screen.getByLabelText('form.fields.isRecurring'))
    expect(screen.queryByText(NOTICE)).toBeNull()
    unmount()

    render(<Fixture expense={expense({ amount_cents: 1850000 })} />)
    type('form.fields.amount', '19500')
    expect(screen.queryByText(NOTICE)).toBeNull()
  })

  it('marks as variable what changes with the treatments, and the person can say otherwise', () => {
    render(<Fixture />)
    expect(isVariable()).toBe(false)
    for (const [type, variable] of [['materials', true], ['rent', false], ['lab_fees', true], ['other', false], ['supplies_dental', true]] as const) {
      choose(type)
      expect([type, isVariable()]).toEqual([type, variable])
    }
    fireEvent.click(screen.getByLabelText('fields.is_variable'))
    expect(isVariable()).toBe(false)
  })

  it('marks as variable the purchase of a supply, and goes back to the type without it', () => {
    render(<Fixture />)
    choose('gloves')
    expect(isVariable()).toBe(true)
    choose('none', 'gloves')
    expect(isVariable()).toBe(false)
  })

  it('shows the boxes empty once the purchase has no supply', async () => {
    render(<Fixture expense={expense({ related_supply_id: 'gloves', quantity: 3 })} />)
    expect(field('form.fields.quantity').value).toBe('3')
    choose('none', 'gloves')
    choose('gloves')
    expect(field('form.fields.quantity').value).toBe('')
    saved.mockClear()
    type('form.fields.quantity', '4')
    save()
    await waitFor(() => expect(saved.mock.lastCall?.[0]).toMatchObject({ quantity: 4 }))
  })

  it('leaves a number when the wheel of the mouse turns over it, because the browser would change it', () => {
    render(<Fixture values={{ is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 10 }} />)
    for (const label of ['form.fields.amount', 'form.fields.recurrenceDay']) {
      field(label).focus()
      expect(document.activeElement).toBe(field(label))
      fireEvent.wheel(field(label))
      expect(document.activeElement).not.toBe(field(label))
    }
  })

  it('moves the day of the repetition with the date, unless the person chose another day', () => {
    render(<Fixture values={{ expense_date: '2026-12-23', is_recurring: true, recurrence_interval: 'monthly', recurrence_day: 23 }} />)
    type('form.fields.date', '2026-12-01')
    expect(field('form.fields.recurrenceDay').value).toBe('1')
    type('form.fields.recurrenceDay', '15')
    type('form.fields.date', '2026-12-05')
    expect(field('form.fields.recurrenceDay').value).toBe('15')
  })

  it('asks for a day only when it repeats every month', () => {
    render(<Fixture values={{ is_recurring: true, recurrence_interval: 'weekly' }} />)
    expect(screen.queryByLabelText('form.fields.recurrenceDay')).toBeNull()
    expect(screen.getByText('form.fields.weeklyHelp')).toBeTruthy()
  })

  it('explains that an automatic expense repeats from another one, without showing the mark of its notes', () => {
    render(<Fixture expense={expense({ parent_expense_id: 'p', notes: 'Local [Auto-generated from recurring expense]' })} />)
    expect(screen.getByText('form.fields.generatedHelp')).toBeTruthy()
    expect(screen.queryByLabelText('form.fields.isRecurring')).toBeNull()
    expect(field('form.fields.notes').value).toBe('Local')
  })

  it('offers to repeat an automatic expense when the recurring one was deleted', () => {
    render(<Fixture expense={expense({ parent_expense_id: 'p', parent_deleted: true })} />)
    expect(screen.queryByText('form.fields.generatedHelp')).toBeNull()
    expect(screen.getByLabelText('form.fields.isRecurring')).toBeTruthy()
  })

  it('says that an expense keeps its links although the lists no longer have them, or did not arrive', () => {
    const links = { category: 'Marketing', campaign_id: 'm', related_fixed_cost_id: 'f', related_supply_id: 's', quantity: 1 }
    const { unmount } = render(<Fixture expense={expense(links)} />)
    expect(screen.getAllByText('form.fields.keptLink', { ignore: 'option' })).toHaveLength(3)
    unmount()
    render(<Fixture expense={expense({ ...links, supply: { id: 's', name: 'Guantes', category: 'insumo' } })} />)
    expect(screen.getByText('Guantes', { ignore: 'option' })).toBeTruthy()
  })

  it('says that an expense is shared among campaigns, and sends nothing about it until another thing is chosen', async () => {
    const shares = [{ campaign_id: 'm1', amount_cents: 3000 }, { campaign_id: 'm2', amount_cents: 1000 }]
    const shared = expense({ category: 'Marketing', campaign_shares: shares })
    const SPRING = '33333333-3333-4333-8333-333333333333'
    const campaigns = [{ value: 'none', label: 'none' }, { value: SPRING, label: 'Spring' }]
    const shown = () => screen.getByLabelText(/^form\.fields\.campaign/).textContent
    render(<Fixture expense={shared} campaigns={campaigns} />)
    expect(shown()).toBe('form.fields.sharedCampaigns')
    screen.getByText('form.fields.sharedCampaignsHelp')

    const sent = async () => {
      saved.mockClear()
      save()
      await waitFor(() => expect(saved).toHaveBeenCalled())
      return saved.mock.lastCall?.[0]
    }
    type('form.fields.vendor', 'Ads')
    expect(await sent()).toEqual({ vendor: 'Ads' })
    choose(SPRING)
    expect(await sent()).toEqual({ vendor: 'Ads', campaign_id: SPRING, campaign_shares: null })
    choose('none', SPRING)
    expect(await sent()).toEqual({ vendor: 'Ads', campaign_shares: null })
    // Thought better of it
    choose('shared')
    expect(shown()).toBe('form.fields.sharedCampaigns')
    expect(await sent()).toEqual({ vendor: 'Ads' })
  })

  it('says when only a part of the expense has a campaign', () => {
    render(<Fixture expense={expense({ category: 'Marketing', campaign_shares: [{ campaign_id: 'm1', amount_cents: 3000 }] })} />)
    expect(screen.getByText('form.fields.partOfCampaign', { ignore: 'option' })).toBeTruthy()
  })

  it('shows the category that it is going to save although the list did not arrive', async () => {
    const shown = () => screen.getByLabelText(/^form\.fields\.category/).textContent
    const { rerender, unmount } = render(<Fixture values={{ amount_pesos: 100 }} categories={[]} />)
    expect(shown()).toBe('categories.otros')
    saved.mockClear()
    save()
    await waitFor(() => expect(saved.mock.lastCall?.[0].category).toBe('Otros'))
    // Once it arrives there is only one of them
    rerender(<Fixture categories={OTHER} />)
    expect(document.querySelectorAll('option[value="Otros"]')).toHaveLength(1)
    unmount()
    render(<Fixture expense={expense({ category: 'Equipos', subcategory: 'Dental' })} categories={[]} />)
    expect(shown()).toBe('categories.equipos')
    expect(screen.getByLabelText('form.fields.subcategory').textContent).toBe('subcategories.dental')
  })

  it.each([
    ['categories', 'services.categories_error', /^form\.fields\.category/],
    ['fixedCosts', 'fixedCosts.loadFailed', 'form.fields.relatedFixedCost'],
    ['supplies', 'supplies.loadFailed', 'form.fields.relatedSupply'],
    ['campaigns', 'messages.campaignsLoadError', 'form.fields.campaign'],
  ] as const)('says next to its field that a list could not be read, and asks for it again: %s', (list, title, label) => {
    const again = vi.fn()
    const { rerender } = render(<Fixture values={{ category: 'Marketing' }} failedLists={{ [list]: again }} />)
    expect(screen.getByRole('alert').textContent).toContain(title)
    const button = screen.getByRole('button', { name: 'retry' })
    button.focus()
    fireEvent.click(button)
    expect(again).toHaveBeenCalledTimes(1)
    // The notice goes away while it is read again, and the keyboard would go back to the start of the window
    rerender(<Fixture />)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.activeElement).toBe(screen.getByLabelText(label))
  })

  it('offers to create an asset only with a new expense', () => {
    const { unmount } = render(<Fixture />)
    expect(screen.getByLabelText('form.fields.createAsset')).toBeTruthy()
    unmount()
    render(<Fixture expense={expense({})} />)
    expect(screen.queryByLabelText('form.fields.createAsset')).toBeNull()
  })
})
