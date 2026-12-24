import { render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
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
})
