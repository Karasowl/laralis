import { fireEvent, render, screen } from '@testing-library/react'
import { FormProvider, useForm } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RecipeLines } from './RecipeLines'
import type { RecipeDraftLine } from './service-draft'

vi.mock('next-intl', () => {
  const t = (key: string, values?: Record<string, string>) => [key, ...Object.values(values ?? {})].join(' ')
  return { useTranslations: () => t, useLocale: () => 'es' }
})
// The list of supplies measures itself when it opens
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
Element.prototype.scrollIntoView = vi.fn()

const options = [
  { value: 'guantes', name: 'Guantes', label: 'Guantes - $1.90' },
  { value: 'resina', name: 'Resina', label: 'Resina - $32.50' },
]
const retry = vi.fn()
const ofClinic = (state: object = {}) => ({ supplies: [], loading: false, loadFailed: false, retry, ...state })

beforeEach(() => retry.mockClear())

type Props = Partial<React.ComponentProps<typeof RecipeLines>>

function Recipe({ lines, ...props }: { lines: RecipeDraftLine[] } & Props) {
  const form = useForm<{ supplies: RecipeDraftLine[] }>({ defaultValues: { supplies: lines } })
  return (
    <FormProvider {...form}>
      <RecipeLines options={options} clinicSupplies={ofClinic()} onAddSeveral={vi.fn()} {...props} />
    </FormProvider>
  )
}

const line = (supply_id = '', quantity = '1') => ({ supply_id, quantity })
const selectors = () => screen.getAllByRole('combobox')

describe('RecipeLines', () => {
  it.each([
    ['they are on their way', { loading: true }, 'loading'],
    ['they could not be read', { loadFailed: true }, 'wizard.supplies_error'],
  ])('says in the list of supplies that %s', (_case, state, text) => {
    render(<Recipe lines={[line()]} options={[]} clinicSupplies={ofClinic(state)} />)
    fireEvent.click(selectors()[0])
    expect(screen.getByRole('listbox').textContent).toBe(text)
  })

  it('only reminds of them when the clinic has none, because the service may use no material', () => {
    const { rerender } = render(<Recipe lines={[line()]} options={[]} />)
    screen.getByText('no_supplies_yet')
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    // They were added from another device while this window was open
    rerender(<Recipe lines={[line()]} />)
    expect(screen.queryByText('no_supplies_yet')).toBeNull()
    expect(selectors()).toHaveLength(1)
  })

  it('lets the person ask again for the supplies that could not be read', () => {
    render(<Recipe lines={[line()]} options={[]} clinicSupplies={ofClinic({ loadFailed: true })} />)
    expect(screen.getByRole('alert').textContent).toContain('wizard.supplies_error')
    fireEvent.click(screen.getByRole('button', { name: 'retry' }))
    expect(retry).toHaveBeenCalledTimes(1)
    // The notice goes away, and the keyboard would go back to the start of the window with it
    expect(document.activeElement).toBe(selectors()[0])
  })

  it('takes the keyboard to the line that follows the removed one, or to the button that adds one after the last', () => {
    render(<Recipe lines={[line('guantes'), line('resina'), line()]} />)
    const remove = (index: number) => {
      const button = screen.getAllByRole('button', { name: /remove/ })[index]
      button.focus()
      fireEvent.click(button)
    }
    remove(0)
    expect(selectors()[0].textContent).toContain('Resina')
    expect(document.activeElement).toBe(selectors()[0])
    remove(1)
    expect(selectors()).toHaveLength(1)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'add_single_supply' }))
  })

  it('removes one supply with a double tap, although the next one takes its place under the finger', () => {
    render(<Recipe lines={[line('guantes'), line('resina'), line()]} />)
    const tapFirst = () => fireEvent.click(screen.getAllByRole('button', { name: /remove/ })[0], { detail: 1 })
    const passOneSecond = () => void vi.setSystemTime(Date.now() + 1000)
    passOneSecond()
    tapFirst()
    tapFirst()
    expect(selectors()).toHaveLength(2)

    passOneSecond()
    tapFirst()
    expect(selectors()).toHaveLength(1)
    vi.useRealTimers()
  })

  it('says of which supply are each quantity and each button that removes it', () => {
    render(<Recipe lines={[line('guantes'), line('resina'), line()]} />)
    const names = () => [...screen.getAllByRole('spinbutton'), ...screen.getAllByRole('button', { name: /remove/ })].map(
      (control) => control.getAttribute('aria-label')
    )
    expect(names()).toEqual([
      'wizard.quantity_of Guantes', 'wizard.quantity_of Resina', null,
      'wizard.remove_from_recipe Guantes', 'wizard.remove_from_recipe Resina', 'remove_supply',
    ])
    // Without a supply yet, its label is enough
    expect(screen.getByRole('spinbutton', { name: 'fields.quantity' })).toBe(screen.getAllByRole('spinbutton')[2])

    fireEvent.click(selectors()[2])
    fireEvent.click(screen.getByRole('option', { name: /Guantes/ }))
    fireEvent.click(screen.getByRole('button', { name: 'wizard.remove_from_recipe Resina' }))
    expect(names()).toEqual([
      'wizard.quantity_of Guantes', 'wizard.quantity_of Guantes',
      'wizard.remove_from_recipe Guantes', 'wizard.remove_from_recipe Guantes',
    ])
  })
})
