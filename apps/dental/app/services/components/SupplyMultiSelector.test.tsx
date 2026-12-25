import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SupplyMultiSelector } from './SupplyMultiSelector'

const supplies = [
  { id: 'a', name: 'Resina compuesta A2', cost_per_portion_cents: 3250 },
  { id: 'b', name: 'Resina fluida', cost_per_portion_cents: 1800 },
  { id: 'c', name: 'Anestesia lidocaína', cost_per_portion_cents: 2300 },
  { id: 'd', name: 'Guantes de nitrilo', cost_per_portion_cents: 190 },
]
const t = (key: string, values?: Record<string, unknown>) => [key, ...Object.values(values ?? {})].join(' ')
const onConfirm = vi.fn()
const onOpenChange = vi.fn()
const retry = vi.fn()
const ofClinic = (state: object = {}) => ({ supplies, loading: false, loadFailed: false, retry, ...state })

// The browser of the tests does not have it
Element.prototype.scrollIntoView = vi.fn()

beforeEach(() => vi.clearAllMocks())

const picker = (props: Partial<React.ComponentProps<typeof SupplyMultiSelector>> = {}) => (
  <SupplyMultiSelector
    open
    onOpenChange={onOpenChange}
    clinicSupplies={ofClinic()}
    onConfirm={onConfirm}
    alreadySelectedIds={[]}
    t={t}
    {...props}
  />
)
const search = (text: string) => fireEvent.change(screen.getByRole('textbox', { name: 'search_supplies' }), { target: { value: text } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const offered = () => screen.getAllByRole('checkbox').map((box) => box.closest('label')?.querySelector('p')?.textContent)
const picked = () => {
  press(screen.getByRole('button', { name: /^add_selected/ }).textContent as string)
  return onConfirm.mock.lastCall?.[0]
}

describe('SupplyMultiSelector', () => {
  it('finds a supply without accents nor capital letters', () => {
    render(picker())
    search('LIDOCAINA')
    expect(offered()).toEqual(['Anestesia lidocaína'])
  })

  it('selects all the ones on screen without losing the ones picked before', () => {
    render(picker())
    fireEvent.click(screen.getByRole('checkbox', { name: /lidocaína/ }))
    search('resina')
    press('select_all')
    expect(screen.getByText('selected_count 3')).not.toBeNull()
    expect(picked().sort()).toEqual(['a', 'b', 'c'])
  })

  it('takes out only the ones on screen', () => {
    render(picker())
    press('select_all')
    search('resina')
    press('deselect_all')
    search('')
    expect(picked().sort()).toEqual(['c', 'd'])
  })

  it('offers only what the recipe does not have yet', () => {
    const { rerender } = render(picker({ alreadySelectedIds: ['a', 'b', 'd'] }))
    expect(offered()).toEqual(['Anestesia lidocaína'])
    search('guantes')
    expect(screen.getByText('no_supplies_found')).not.toBeNull()
    search('')
    rerender(picker({ alreadySelectedIds: ['a', 'b', 'c', 'd'] }))
    expect(screen.getByText('all_supplies_added')).not.toBeNull()
  })

  it('does not say that everything was added when the clinic has no supplies', () => {
    render(picker({ clinicSupplies: ofClinic({ supplies: [] }) }))
    expect(screen.getByText('noSuppliesAvailable')).not.toBeNull()
  })

  it('does not say that there are no supplies while they arrive or when they could not be read', () => {
    const { rerender } = render(picker({ clinicSupplies: ofClinic({ supplies: [], loading: true }) }))
    expect(screen.getByRole('status').textContent).toBe('loading')
    expect(screen.queryByText('noSuppliesAvailable')).toBeNull()
    rerender(picker({ clinicSupplies: ofClinic({ supplies: [], loadFailed: true }) }))
    expect(screen.getByRole('alert').textContent).toContain('wizard.supplies_error')
    expect(screen.queryByText('noSuppliesAvailable')).toBeNull()
    screen.getByRole('button', { name: 'retry' }).focus()
    press('retry')
    expect(retry).toHaveBeenCalledTimes(1)
    // The notice goes away, and the keyboard would end in the window behind
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
  })

  it('gives the keyboard back to the button that opened it, without moving what is behind', async () => {
    const window = (open: boolean) => <><button type="button">opener</button>{picker({ open })}</>
    const { rerender } = render(window(false))
    const opener = screen.getByRole('button', { name: 'opener' })
    opener.focus()
    rerender(window(true))
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
    const focus = vi.spyOn(opener, 'focus')
    rerender(window(false))
    await waitFor(() => expect(document.activeElement).toBe(opener))
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    // Other pieces of the window also bring things into view, the button is the last one
    expect(vi.mocked(opener.scrollIntoView).mock.contexts.at(-1)).toBe(opener)
    expect(opener.scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' })
  })

  it('adds them once when the button is tapped twice, because the window takes a moment to go away', () => {
    function Editor() {
      const [open, setOpen] = useState(true)
      return picker({ open, onOpenChange: setOpen })
    }
    const styleOf = window.getComputedStyle.bind(window)
    const styles = vi.spyOn(window, 'getComputedStyle').mockImplementation((element) =>
      Object.assign(styleOf(element), { animationName: element.getAttribute('data-state') ?? 'none' })
    )
    render(<Editor />)
    press('select_all')
    const add = screen.getByRole('button', { name: /^add_selected/ })
    fireEvent.click(add)
    expect(add.isConnected).toBe(true)
    fireEvent.click(add)
    expect(onConfirm).toHaveBeenCalledTimes(1)
    styles.mockRestore()
  })

  it('starts empty every time and closes with a button in the language of the person', () => {
    const { rerender } = render(picker())
    press('select_all')
    press('close')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    rerender(picker({ open: false }))
    rerender(picker())
    expect(screen.getByText('selected_count 0')).not.toBeNull()
  })
})
