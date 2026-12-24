import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Patient } from '@/lib/types'
import { PatientDialog } from './PatientDialog'

vi.mock('@/hooks/use-patients', () => ({
  usePatientOrigins: () => ({ campaigns: [], platforms: [], status: 'ready' }),
}))

const onClose = vi.fn()
const onUpdate = vi.fn()
const patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba', email: 'ana@laralis.test' } as unknown as Patient

const field = (name: string) => document.getElementById(`patient-${name}`) as HTMLInputElement
const write = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })

beforeEach(async () => {
  vi.clearAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  render(
    <PatientDialog
      target={{ patient }} onClose={onClose} patients={[]} canCreateCampaigns={false} onCreate={vi.fn()} onUpdate={onUpdate}
    />
  )
  await screen.findByRole('dialog')
})

describe('the form of a patient', () => {
  it('neither closes nor asks while it is being saved', async () => {
    let finish = (_result: { ok: boolean }) => {}
    onUpdate.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    write('phone', '7221234567')
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByText('confirm')).toBeNull()

    await act(async () => finish({ ok: true }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('says what is wrong once the person is in the next field, and stops while it is corrected', async () => {
    const message = 'patients.errors.email_invalid'
    write('email', 'ana@')
    fireEvent.blur(field('email'))
    // Shown right away, it would move the next field from under the finger
    await act(async () => {})
    expect(screen.queryByText(message)).toBeNull()
    expect(await screen.findByText(message)).toBeDefined()

    write('email', 'ana@laralis.test')
    await waitFor(() => expect(screen.queryByText(message)).toBeNull())
  })
})
