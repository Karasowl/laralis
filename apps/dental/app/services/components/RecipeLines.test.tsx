import { fireEvent, render, screen } from '@testing-library/react'
import { FormProvider, useForm } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RecipeLines } from './RecipeLines'
import type { RecipeDraftLine } from './service-draft'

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
    ['there are none', {}, 'no_supplies_found'],
  ])('says in the list of supplies that %s', (_case, state, text) => {
    render(<Recipe lines={[line()]} options={[]} clinicSupplies={ofClinic(state)} />)
    fireEvent.click(selectors()[0])
    expect(screen.getByRole('listbox').textContent).toBe(text)
  })

  it('lets the person ask again for the supplies that could not be read', () => {
    render(<Recipe lines={[line()]} options={[]} clinicSupplies={ofClinic({ loadFailed: true })} />)
    expect(screen.getByRole('alert').textContent).toContain('wizard.supplies_error')
    fireEvent.click(screen.getByRole('button', { name: 'retry' }))
    expect(retry).toHaveBeenCalledTimes(1)
    // The notice goes away, and the keyboard would go back to the start of the window with it
    expect(document.activeElement).toBe(selectors()[0])
  })
})
