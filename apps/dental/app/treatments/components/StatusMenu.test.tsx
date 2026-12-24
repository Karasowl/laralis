import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { StatusMenu } from './StatusMenu'

it('opens on the state it has, so one more Enter leaves it as it was', () => {
  const onChange = vi.fn(async () => undefined)
  render(<StatusMenu value="cancelled" onChange={onChange} />)

  fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' })
  const current = screen.getByRole('menuitemradio', { name: 'states.cancelled' })
  expect(document.activeElement).toBe(current)

  fireEvent.keyDown(current, { key: 'Enter' })
  expect(onChange).not.toHaveBeenCalled()
})
