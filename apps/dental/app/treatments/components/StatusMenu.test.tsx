import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { StatusMenu } from './StatusMenu'

const press = async (key: string) => {
  fireEvent.keyDown(document.activeElement!, { key })
  // The menu moves the cursor a moment later, and draws itself again
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
}

it('opens on the state it has, so one more Enter leaves it as it was', async () => {
  const onChange = vi.fn(async () => undefined)
  render(<StatusMenu value="cancelled" onChange={onChange} />)

  screen.getByRole('button').focus()
  await press('Enter')
  expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: 'states.cancelled' }))

  await press('Enter')
  expect(onChange).not.toHaveBeenCalled()
})

it('is changed with the keyboard, and gives the cursor back once it is saved', async () => {
  let finish: () => void = () => undefined
  const onChange = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
  render(<StatusMenu value="pending" onChange={onChange} />)
  const button = screen.getByRole('button')

  button.focus()
  await press('Enter')
  await press('ArrowDown')
  expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: 'states.completed' }))
  await press('Enter')
  expect(onChange).toHaveBeenCalledWith('completed')
  expect(document.activeElement).toBe(button)

  // It does not open again until it is saved
  await press('Enter')
  expect(screen.queryByRole('menu')).toBeNull()
  await act(async () => finish())
  expect(screen.queryByRole('menu')).toBeNull()
  await press('Enter')
  expect(screen.queryByRole('menu')).not.toBeNull()
})

it('goes on in the next row when the change takes this one out of the list', async () => {
  function List() {
    const [rows, setRows] = useState(['ana', 'beto'])
    const change = async () => { setTimeout(() => setRows(['beto']), 50) }
    return (
      <table>
        <tbody>
          {rows.map((row) => (
            <tr key={row}><td data-testid={row}><StatusMenu value="pending" onChange={change} /></td></tr>
          ))}
        </tbody>
      </table>
    )
  }
  render(<List />)

  screen.getByTestId('ana').querySelector('button')!.focus()
  await press('Enter')
  await press('ArrowDown')
  await press('Enter')

  await waitFor(() => expect(screen.queryByTestId('ana')).toBeNull())
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('beto').querySelector('button')))
})
