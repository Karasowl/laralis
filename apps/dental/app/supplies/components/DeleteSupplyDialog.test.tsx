import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Supply } from '@/lib/types'
import { DeleteSupplyDialog } from './DeleteSupplyDialog'

const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('sonner', () => ({ toast }))
// The button stays on the screen while the dialog closes, like the real one
vi.mock('@/components/ui/ConfirmDialog', () => ({
  ConfirmDialog: (props: { onConfirm: () => void; onOpenChange: (open: boolean) => void }) => (
    <button onClick={() => { props.onConfirm(); props.onOpenChange(false) }}>delete</button>
  ),
}))

const gloves = { id: 'gloves', clinic_id: 'norte', name: 'Guantes' } as Supply
const onFinished = vi.fn()
const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()

function Screen() {
  const [open, setOpen] = useState(true)
  return <DeleteSupplyDialog open={open} supply={gloves} onClose={() => setOpen(false)} onFinished={onFinished} />
}
const press = () => fireEvent.click(screen.getByRole('button', { name: 'delete' }))

beforeEach(() => {
  vi.clearAllMocks()
  request.mockReset().mockResolvedValue(Response.json({ data: null }))
  vi.stubGlobal('fetch', request)
  render(<Screen />)
})

describe('DeleteSupplyDialog', () => {
  it('deletes the supply of its clinic only once when the person double clicks', async () => {
    press()
    press()
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(request.mock.calls.map(([url, init]) => `${init.method} ${url}`)).toEqual(['DELETE /api/supplies/gloves?clinicId=norte'])
    expect(onFinished).toHaveBeenCalledTimes(1)
  })

  it('shows for longer which services use the supply', async () => {
    request.mockResolvedValue(Response.json({ error: 'supply_in_use', message: 'Lo usa Limpieza' }, { status: 409 }))
    press()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Lo usa Limpieza', { duration: 20_000 }))
  })

  it('reads the list again when the answer got lost, because the supply may be gone', async () => {
    request.mockRejectedValue(new TypeError('Failed to fetch'))
    press()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('supplies.errors.unexpected', expect.anything()))
    expect(onFinished).toHaveBeenCalledTimes(1)
  })
})
