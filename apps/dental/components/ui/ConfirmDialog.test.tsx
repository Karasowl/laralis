import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

describe('ConfirmDialog', () => {
  it('does not confirm while the confirmation is not allowed', () => {
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Eliminar datos"
        confirmText="Sí, eliminar"
        confirmDisabled
        onConfirm={onConfirm}
      />
    )
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Sí, eliminar' })

    fireEvent.click(button)

    expect(button.disabled).toBe(true)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('confirms once when the button is pressed twice in a row', async () => {
    const onConfirm = vi.fn()
    render(<ConfirmDialog open onOpenChange={() => {}} title="Eliminar gasto" confirmText="Eliminar" onConfirm={onConfirm} />)
    const button = screen.getByRole('button', { name: 'Eliminar' })

    await act(async () => {
      fireEvent.click(button)
      fireEvent.click(button)
    })

    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  describe('right after it opens', () => {
    afterEach(() => vi.useRealTimers())

    const ask = () => {
      vi.useFakeTimers()
      const onConfirm = vi.fn()
      const onOpenChange = vi.fn()
      render(<ConfirmDialog open onOpenChange={onOpenChange} title="Eliminar servicio" confirmText="Eliminar" onConfirm={onConfirm} />)
      return { onConfirm, onOpenChange, button: screen.getByRole('button', { name: 'Eliminar' }) }
    }
    // A tap says how many times it was pressed. The click of a key does not
    const tap = (button: HTMLElement) => act(async () => { fireEvent.click(button, { detail: 1 }) })

    it('leaves out the second tap of a double tap on the option that opened it', async () => {
      const { onConfirm, onOpenChange, button } = ask()

      await act(async () => { vi.advanceTimersByTime(300) })
      await tap(button)
      expect(onConfirm).not.toHaveBeenCalled()
      expect(onOpenChange).not.toHaveBeenCalled()

      await act(async () => { vi.advanceTimersByTime(200) })
      await tap(button)
      expect(onConfirm).toHaveBeenCalledTimes(1)
    })

    it.each(['Enter', ' '])('leaves out the key "%s" too, and the others go on working', async (key) => {
      const { button } = ask()

      // False means that the browser does not turn the key into a click
      expect(fireEvent.keyDown(button, { key })).toBe(false)
      expect(fireEvent.keyDown(button, { key: 'ArrowDown' })).toBe(true)

      await act(async () => { vi.advanceTimersByTime(500) })
      expect(fireEvent.keyDown(button, { key })).toBe(true)
    })
  })
})
