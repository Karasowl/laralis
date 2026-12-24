import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RefundDialog } from '@/components/ui/RefundDialog'

const reasonBox = () => screen.getByRole('textbox') as HTMLTextAreaElement

function renderDialog(onConfirm: (reason: string) => Promise<boolean>) {
  const onOpenChange = vi.fn()
  render(<RefundDialog open onOpenChange={onOpenChange} onConfirm={onConfirm} />)
  fireEvent.change(reasonBox(), { target: { value: '  Se cobró dos veces  ' } })
  return onOpenChange
}

describe('RefundDialog', () => {
  it('stays open with the reason while it is being saved, and when it was not saved', async () => {
    let finish: (saved: boolean) => void = () => undefined
    const onConfirm = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve }))
    const onOpenChange = renderDialog(onConfirm)

    fireEvent.click(screen.getByRole('button', { name: 'button' }))
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' })
    finish(false)

    await waitFor(() => expect(reasonBox().disabled).toBe(false))
    expect(onConfirm).toHaveBeenCalledWith('Se cobró dos veces')
    expect(reasonBox().value).toBe('  Se cobró dos veces  ')
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('closes when it was saved', async () => {
    const onOpenChange = renderDialog(async () => true)

    fireEvent.click(screen.getByRole('button', { name: 'button' }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })
})
