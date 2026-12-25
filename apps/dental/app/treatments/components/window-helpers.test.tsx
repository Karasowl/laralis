import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { FormModal } from '@/components/ui/form-modal'
import { RefundDialog } from '@/components/ui/RefundDialog'
import { DeleteDialog } from './DeleteDialog'
import { DiscardDialog, useCarefulClose } from './DiscardDialog'
import { PaymentDialog } from './PaymentDialog'
import { useLastShown, useWindowFocus } from './window-helpers'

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

/** What the browser of the phone gives to hear the Back button. jsdom does not have it */
class FakeCloseWatcher {
  static waiting: FakeCloseWatcher[] = []
  onclose: (() => void) | null = null
  constructor() {
    FakeCloseWatcher.waiting.push(this)
  }
  destroy() {
    FakeCloseWatcher.waiting = FakeCloseWatcher.waiting.filter((watcher) => watcher !== this)
  }
}
/** Another one also gives the focus back, a moment after the window is gone */
const settle = () => act(() => new Promise((resolve) => { setTimeout(resolve, 50) }))
const goBack = () => act(() => FakeCloseWatcher.waiting.pop()?.onclose?.())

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

  // The calendar opens them through the address, and until then nothing in the list had the cursor
  it.each(['form', 'payment'])('%s leaves the cursor in the page when no button opened it', async (name) => {
    function Form({ open, close }: OpenProps) {
      useWindowFocus(open)
      return <FormModal open={open} onOpenChange={close} title="form"><input /></FormModal>
    }
    const Window = { ...windows, form: Form }[name]!
    function OpenedByAddress() {
      const [open, setOpen] = useState(true)
      return (
        <>
          <button>side menu</button>
          <main><button>add</button><button>other</button></main>
          <Window open={open} close={() => setOpen(false)} />
        </>
      )
    }
    render(<OpenedByAddress />)
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText('add')))
  })

  describe('with the Back button of the phone', () => {
    beforeEach(() => vi.stubGlobal('CloseWatcher', FakeCloseWatcher))
    afterEach(() => vi.unstubAllGlobals())

    it.each(Object.keys(windows))('%s closes, and the next touch is of the page again', async (name) => {
      render(<Page Window={windows[name]} />)
      fireEvent.click(screen.getByText('opener'))
      const role = /refund|delete/.test(name) ? 'alertdialog' : 'dialog'
      await screen.findByRole(role)

      goBack()
      await waitFor(() => expect(screen.queryByRole(role)).toBeNull())
      expect(FakeCloseWatcher.waiting).toHaveLength(0)
    })

    it('a form with something written asks first, and Back again keeps writing', async () => {
      const onClose = vi.fn()
      function Form() {
        const { requestClose, question } = useCarefulClose({ isSaving: false, hasChanges: () => true, onClose })
        useWindowFocus(true)
        return (
          <>
            <FormModal open onOpenChange={(open) => !open && requestClose()} title="form"><input /></FormModal>
            {question}
          </>
        )
      }
      render(<Form />)
      await screen.findByRole('dialog', { name: 'form' })

      goBack()
      expect(await screen.findByRole('button', { name: 'confirm' })).toBeDefined()
      goBack()
      await waitFor(() => expect(screen.queryByRole('button', { name: 'confirm' })).toBeNull())
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  it('a form does not ask again when the shared window has just asked', async () => {
    const onClose = vi.fn()
    function Form() {
      const { requestClose, question } = useCarefulClose({ isSaving: false, hasChanges: () => true, onClose })
      const [isAsking, setIsAsking] = useState(true)
      return (
        <>
          <ConfirmDialog open={isAsking} onOpenChange={setIsAsking} title="shared" onConfirm={requestClose} confirmText="leave" />
          <button onClick={requestClose}>cancel</button>
          {question}
        </>
      )
    }
    render(<Form />)
    fireEvent.click(await screen.findByRole('button', { name: 'leave' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    fireEvent.click(screen.getByText('cancel'))
    expect(await screen.findByRole('button', { name: 'confirm' })).toBeDefined()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  describe('opened from a row of a list', () => {
    type ListProps = { Window: (props: OpenProps & { remove: () => void; settle: () => void }) => JSX.Element }
    function List({ Window }: ListProps) {
      const [rows, setRows] = useState(['ana', 'beto'])
      const [owing, setOwing] = useState(['ana', 'beto'])
      const [open, setOpen] = useState(false)
      return (
        <>
          <table>
            <tbody>
              {rows.map((row) => (
                <tr key={row}>
                  <td><button aria-haspopup="menu">status {row}</button></td>
                  <td>
                    {owing.includes(row) && <button onClick={() => setOpen(true)}>pay {row}</button>}
                    <button aria-haspopup="menu" onClick={() => setOpen(true)}>menu {row}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Window
            open={open} close={() => setOpen(false)}
            remove={() => setRows(['beto'])} settle={() => setOwing(['beto'])}
          />
        </>
      )
    }
    const openFrom = (name: string) => {
      screen.getByText(name).focus()
      fireEvent.click(screen.getByText(name))
    }

    it('goes on in the next row when that one is deleted', async () => {
      render(<List Window={({ open, close, remove }) => (
        <DeleteDialog
          open={open} title="title" description="description" onClose={close}
          onDelete={async () => { remove(); return { ok: true } }}
        />
      )} />)
      openFrom('menu ana')
      fireEvent.click(await screen.findByRole('button', { name: 'delete' }))

      await waitFor(() => expect(document.activeElement).toBe(screen.getByText('menu beto')))
    })

    it('goes on in the next row when this one leaves the list after the window closed', async () => {
      let leave: () => void = () => undefined
      render(<List Window={({ open, close, remove }) => {
        leave = remove
        return <PaymentDialog open={open} onOpenChange={close} treatment={treatment} onSubmit={saved} />
      }} />)
      openFrom('pay ana')
      fireEvent.submit(await screen.findByLabelText('paymentAmount'))
      await waitFor(() => expect(document.activeElement).toBe(screen.getByText('menu ana')))

      act(() => leave())
      await waitFor(() => expect(document.activeElement).toBe(screen.getByText('menu beto')))
    })

    // The next Enter would charge the same patient again, or the one below
    it.each([
      ['something is still owed', () => {}, 'menu ana'],
      ['nothing is owed anymore', ({ settle }: { settle: () => void }) => settle(), 'menu ana'],
      ['the list only has the ones that owe', ({ remove }: { remove: () => void }) => remove(), 'menu beto'],
    ])('does not leave the cursor on a button that charges when %s', async (_name, change, expected) => {
      render(<List Window={({ open, close, ...list }) => (
        <PaymentDialog
          open={open} onOpenChange={close} treatment={treatment}
          onSubmit={async () => { change(list); return { ok: true } }}
        />
      )} />)
      openFrom('pay ana')
      fireEvent.submit(await screen.findByLabelText('paymentAmount'))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      await settle()
      expect(document.activeElement).toBe(screen.getByText(expected))
    })

    it('goes on in the next row when what was saved in a form takes this one out', async () => {
      let leave: () => void = () => undefined
      render(<List Window={({ open, close, remove }) => {
        leave = remove
        useWindowFocus(open)
        return <FormModal open={open} onOpenChange={close} title="form"><input /></FormModal>
      }} />)
      openFrom('menu ana')
      await screen.findByRole('dialog')
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
      await settle()
      expect(document.activeElement).toBe(screen.getByText('menu ana'))

      act(() => leave())
      await settle()
      expect(document.activeElement).toBe(screen.getByText('menu beto'))
    })

    it('goes on in the next row when it is already out before the form closes', async () => {
      render(<List Window={({ open, close, remove }) => {
        useWindowFocus(open)
        return <FormModal open={open} onOpenChange={() => { remove(); close() }} title="form"><input /></FormModal>
      }} />)
      openFrom('menu ana')
      await screen.findByRole('dialog')
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
      await settle()

      expect(document.activeElement).toBe(screen.getByText('menu beto'))
    })
  })

  // Held down, it opened the menu where the cursor went on, and its first option: to charge the next patient
  it.each(['payment', 'delete', 'form'])('%s closed with a long Enter does nothing else until the key is let go', async (name) => {
    function Form({ open, close }: OpenProps) {
      useWindowFocus(open)
      return <FormModal open={open} onOpenChange={close} title="form"><input /></FormModal>
    }
    const heard = vi.fn()
    render(<div onKeyDown={heard}><Page Window={{ ...windows, form: Form }[name]!} /></div>)
    const opener = screen.getByText('opener')
    opener.focus()
    fireEvent.click(opener)
    const dialog = await screen.findByRole(name === 'delete' ? 'alertdialog' : 'dialog')
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(opener))
    heard.mockClear()

    // False when the browser was told not to go on with it
    expect(fireEvent.keyDown(opener, { key: 'Enter', repeat: true })).toBe(false)
    expect(heard).not.toHaveBeenCalled()

    fireEvent.keyUp(opener, { key: 'Enter' })
    expect(fireEvent.keyDown(opener, { key: 'Enter' })).toBe(true)
    expect(fireEvent.keyDown(opener, { key: 'ArrowDown', repeat: true })).toBe(true)
    expect(heard).toHaveBeenCalledTimes(2)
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
