import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InputField } from '@/components/ui/form-field'
import { FocusedContent } from './FocusedContent'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('FocusedContent', () => {
  it.each([
    ['the button that opened the dialog', '<button id="opener">Discount</button>', '#opener'],
    // The option disappears with its menu
    ['the button of the menu that opened it', '<button id="opener">...</button><div role="menu" aria-labelledby="opener"><button id="option">Discount</button></div>', '#option'],
  ])('takes the focus and gives it back to %s', async (_what, page, pressed) => {
    const behind = document.body.appendChild(document.createElement('div'))
    behind.innerHTML = page
    behind.querySelector<HTMLElement>(pressed)?.focus()

    const { container, unmount } = render(<FocusedContent>Amount</FocusedContent>)
    await waitFor(() => expect(document.activeElement).toBe(container.firstChild))
    behind.querySelector('[role=menu]')?.remove()
    unmount()
    expect(document.activeElement?.id).toBe('opener')
  })

  it('leaves a number as it was half written when the person comes back from another app', () => {
    const select = vi.spyOn(HTMLInputElement.prototype, 'select')
    render(<FocusedContent><InputField label="Hours" type="number" defaultValue="7" /></FocusedContent>)
    const hours = screen.getByLabelText('Hours')
    hours.focus()
    expect(select).toHaveBeenCalledTimes(1)

    // The browser tells the field, which is still the one that has the keyboard
    fireEvent.blur(hours)
    fireEvent.focus(hours)
    expect(select).toHaveBeenCalledTimes(1)

    // Coming from another field, the first key goes over the number
    hours.blur()
    hours.focus()
    expect(select).toHaveBeenCalledTimes(2)
  })
})
