import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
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
})
