import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { leaveNumberOnWheel } from './leave-number-on-wheel'

function show() {
  render(
    <div onWheel={leaveNumberOnWheel}>
      <input type="number" aria-label="price" defaultValue="800" />
      <input type="number" aria-label="minutes" defaultValue="60" />
      <input type="text" aria-label="name" defaultValue="Resina" />
    </div>
  )
}

describe('leaveNumberOnWheel', () => {
  it('leaves the number that has the focus, because the browser would change it', () => {
    show()
    screen.getByLabelText('price').focus()
    fireEvent.wheel(screen.getByLabelText('price'))
    expect(document.activeElement).not.toBe(screen.getByLabelText('price'))
  })

  it('does not take the focus away when the wheel turns over something else', () => {
    show()
    screen.getByLabelText('price').focus()
    fireEvent.wheel(screen.getByLabelText('minutes'))
    expect(document.activeElement).toBe(screen.getByLabelText('price'))

    screen.getByLabelText('name').focus()
    fireEvent.wheel(screen.getByLabelText('name'))
    expect(document.activeElement).toBe(screen.getByLabelText('name'))
  })
})
