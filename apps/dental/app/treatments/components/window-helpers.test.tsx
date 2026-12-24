import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RefundDialog } from '@/components/ui/RefundDialog'
import { DeleteDialog } from './DeleteDialog'
import { DiscardDialog } from './DiscardDialog'
import { PaymentDialog } from './PaymentDialog'
import { useLastShown } from './window-helpers'

const treatment = { id: 'treatment-1', price_cents: 10000, amount_paid_cents: 0, pending_balance_cents: 10000 }
const saved = vi.fn(async () => ({ ok: true }))

type OpenProps = { open: boolean; close: () => void }

const windows: Record<string, (props: OpenProps) => JSX.Element> = {
  payment: ({ open, close }) => (
    <PaymentDialog open={open} onOpenChange={close} treatment={open ? treatment : null} onSubmit={saved} />
  ),
  refund: ({ open, close }) => <RefundDialog open={open} onOpenChange={close} onConfirm={async () => true} />,
  delete: ({ open, close }) => <DeleteDialog open={open} title="title" description="description" onClose={close} onDelete={saved} />,
  discard: ({ open, close }) => <DiscardDialog open={open} onKeepEditing={close} onDiscard={close} />,
}

function Page({ Window }: { Window: (props: OpenProps) => JSX.Element }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>opener</button>
      <Window open={open} close={() => setOpen(false)} />
    </>
  )
}

describe('the windows of the zone', () => {
  it.each(Object.keys(windows))('%s takes the keyboard in and gives it back', async (name) => {
    render(<Page Window={windows[name]} />)
    const opener = screen.getByText('opener')
    opener.focus()

    fireEvent.click(opener)
    const dialog = await screen.findByRole(/refund|delete/.test(name) ? 'alertdialog' : 'dialog')
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(opener))
  })

  it('still knows what it was showing while it slides out', () => {
    let close: () => void = () => undefined
    function Title() {
      const [target, setTarget] = useState<string | null>('Ana Torres')
      close = () => setTarget(null)
      return <p>{useLastShown(target)}</p>
    }
    render(<Title />)

    act(() => close())

    expect(screen.getByText('Ana Torres')).toBeDefined()
  })
})
