import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Patient } from '@/lib/types'
import { PatientDialog, type PatientDialogTarget } from './PatientDialog'

vi.mock('@/hooks/use-patients', () => ({
  usePatientOrigins: () => ({ campaigns: [], platforms: [], status: 'ready' }),
}))

const onClose = vi.fn()
const onCreate = vi.fn()
const onUpdate = vi.fn()
const patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba', email: 'ana@laralis.test' } as unknown as Patient

const field = (name: string) => document.getElementById(`patient-${name}`) as HTMLInputElement
const write = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })

const save = () => fireEvent.click(screen.getByRole('button', { name: 'common.save' }))

async function open(target: PatientDialogTarget = { patient }) {
  render(
    <PatientDialog
      target={target} onClose={onClose} patients={[]} canCreateCampaigns={false} onCreate={onCreate} onUpdate={onUpdate}
    />
  )
  await screen.findByRole('dialog')
}

beforeEach(() => {
  vi.resetAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
})

describe('the form of a patient', () => {
  it('neither closes nor asks while it is being saved', async () => {
    await open()
    let finish = (_result: { ok: boolean }) => {}
    onUpdate.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    write('phone', '7221234567')
    save()
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByText('confirm')).toBeNull()

    await act(async () => finish({ ok: true }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows what somebody else wrote in the notes meanwhile, and keeps what is typed to save it after', async () => {
    onUpdate.mockResolvedValueOnce({ ok: false, code: 'changed_meanwhile', changed: { notes: 'Alergia a la penicilina' } })
    await open({ patient: { ...patient, notes: 'Alergia' } })
    write('notes', 'Alergia. Llega tarde')
    save()

    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toContain('Alergia a la penicilina')
    await waitFor(() => expect(document.activeElement).toBe(notice))
    expect(field('notes').value).toBe('Alergia. Llega tarde')
    expect(onClose).not.toHaveBeenCalled()

    onUpdate.mockResolvedValue({ ok: true })
    save()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onUpdate.mock.calls.map(([, changes]) => changes)).toEqual([
      { notes: 'Alergia. Llega tarde', seen: [{ notes: 'Alergia' }] },
      { notes: 'Alergia. Llega tarde', seen: [{ notes: 'Alergia a la penicilina' }] },
    ])
  })

  it('sends again the phone that was there, when the answer to a wrong one got lost', async () => {
    onUpdate.mockResolvedValueOnce({ ok: false, isLost: true })
    await open({ patient })
    const before = field('phone').value
    write('phone', '7229999999')
    save()
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))
    expect(onClose).not.toHaveBeenCalled()

    onUpdate.mockResolvedValue({ ok: true })
    write('phone', before)
    save()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onUpdate).toHaveBeenLastCalledWith(patient.id, { phone: before })
  })

  it('says what is wrong once the person is in the next field, and stops while it is corrected', async () => {
    await open()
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

  it('does not make up a last name to correct the phone of whoever never gave one', async () => {
    onUpdate.mockResolvedValue({ ok: true })
    await open({ patient: { id: 'p2', first_name: 'Madonna', last_name: null } as unknown as Patient })
    write('phone', '7221234567')
    save()

    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('p2', { phone: '7221234567' }))
  })

  it.each([
    ['a new patient', {}],
    ['one who had it', { patient }],
  ])('asks for the last name of %s', async (_name, target) => {
    await open(target)
    write('first_name', 'Eva')
    write('last_name', ' ')
    save()

    expect(await screen.findByText('patients.errors.last_name_required')).toBeDefined()
    expect(onCreate).not.toHaveBeenCalled()
    expect(onUpdate).not.toHaveBeenCalled()
  })
})
