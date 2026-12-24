import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrescriptionSaveResult } from '@/hooks/use-prescriptions'
import type { Prescription } from '@/lib/types'
import { PrescriptionDialog, type PrescriptionDialogTarget } from './PrescriptionDialog'

// Only offers its options; the search is not under test
vi.mock('@/components/ui/select-with-create', () => ({
  SelectWithCreate: ({ options, disabled, onValueChange }: any) => options.map((option: any) => (
    <button key={option.value} type="button" disabled={disabled} onClick={() => onValueChange(option.value)}>
      {option.label}
    </button>
  )),
}))

const onClose = vi.fn()
const onCreate = vi.fn(async (..._sent: unknown[]): Promise<PrescriptionSaveResult> => ({ ok: true }))
const onUpdate = vi.fn(async (..._sent: unknown[]): Promise<PrescriptionSaveResult> => ({ ok: true }))
const reload = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  onCreate.mockResolvedValue({ ok: true })
  Element.prototype.scrollIntoView = vi.fn()
})

const patients = { options: [{ value: 'p1', label: 'Ana Sol' }, { value: 'p2', label: 'Luis' }], loading: false, failed: false, reload }

const open = (target: PrescriptionDialogTarget = { kind: 'create' }, list = patients) =>
  render(<PrescriptionDialog target={target} onClose={onClose} patients={list} onCreate={onCreate} onUpdate={onUpdate} />)

const input = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement
const medication = (number: number) => within(screen.getByRole('group', { name: `fields.medication ${number}` }))
const names = () => screen.getAllByRole('textbox', { name: 'fields.medication_name' }).map((field) => (field as HTMLInputElement).value)
const write = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

function writeMedication(number: number, name: string) {
  write(medication(number).getByRole('textbox', { name: 'fields.medication_name' }), name)
  write(medication(number).getByRole('textbox', { name: 'fields.dosage' }), '1 tableta')
  write(medication(number).getByRole('textbox', { name: 'fields.frequency' }), 'Cada 8 horas')
}

function writeAll() {
  press('Ana Sol')
  write(input('fields.prescriber_name'), 'Dra. Uno')
  writeMedication(1, 'Ibuprofeno')
}

const saved = {
  id: 'rx-1',
  patient_id: 'p9',
  patient: { id: 'p9', first_name: 'Eva', last_name: null },
  prescription_number: '2026-00012',
  prescription_date: '2026-12-01',
  prescriber_name: 'Dra. Uno',
  diagnosis: 'Pulpitis',
  status: 'active',
  items: [
    { id: 'i2', medication_name: 'Ibuprofeno', dosage: '1', frequency: 'Cada 6 horas', sort_order: 1 },
    { id: 'i1', medication_name: 'Amoxicilina', dosage: '1', frequency: 'Cada 8 horas', sort_order: 0 },
  ],
} as unknown as Prescription

describe('the patients to choose from', () => {
  it('are asked for again when it opens, unless they are on their way', async () => {
    const { unmount } = open()
    expect(reload).toHaveBeenCalledTimes(1)
    unmount()

    open({ kind: 'create' }, { ...patients, loading: true })
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('writing a prescription', () => {
  it('saves it and closes', async () => {
    open()
    writeAll()
    press('common.save')

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({
      patient_id: 'p1',
      prescriber_name: 'Dra. Uno',
      items: [expect.objectContaining({ medication_name: 'Ibuprofeno', frequency: 'Cada 8 horas' })],
    }), expect.any(String))
  })

  it('is the same prescription when it is sent again, and another one in another form', async () => {
    onCreate.mockResolvedValue({ ok: false })
    const { unmount } = open()
    writeAll()
    press('common.save')
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1))
    await waitFor(() => expect((screen.getByRole('button', { name: 'common.save' }) as HTMLButtonElement).disabled).toBe(false))
    press('common.save')
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(2))
    unmount()

    open()
    writeAll()
    press('common.save')
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(3))

    const [first, again, other] = onCreate.mock.calls.map((call: unknown[]) => call[1])
    expect(first).toEqual(expect.any(String))
    expect(again).toBe(first)
    expect(other).not.toBe(first)
  })

  it('stays open with everything written when it is not saved', async () => {
    onCreate.mockResolvedValue({ ok: false })
    open()
    writeAll()
    press('common.save')

    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1))
    await waitFor(() => expect((screen.getByRole('button', { name: 'common.save' }) as HTMLButtonElement).disabled).toBe(false))
    expect(onClose).not.toHaveBeenCalled()
    expect(input('fields.prescriber_name').value).toBe('Dra. Uno')
    expect(names()).toEqual(['Ibuprofeno'])
  })

  it('does not close nor save twice while it is being saved', async () => {
    let finish = (_saved: PrescriptionSaveResult) => {}
    onCreate.mockImplementation(() => new Promise<PrescriptionSaveResult>((resolve) => { finish = resolve }))
    open()
    writeAll()
    press('common.save')
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1))

    press('common.save')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByText('confirm')).toBeNull()

    finish({ ok: true })
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onCreate).toHaveBeenCalledTimes(1)
  })

  describe('the day of the prescription', () => {
    const day = () => screen.getByLabelText(/^fields\.date/) as HTMLInputElement
    const yearsFromNow = (years: number) => `${new Date().getFullYear() + years}-06-15`

    it('is not one that is still to come', async () => {
      open()
      writeAll()
      write(day(), yearsFromNow(1))
      press('common.save')
      expect(await screen.findByText('prescriptions.errors.date_in_future')).toBeTruthy()
      expect(onCreate).not.toHaveBeenCalled()

      write(day(), yearsFromNow(-1))
      press('common.save')
      await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1))
    })

    it('has a notice when it is more than a year old, and is saved all the same', async () => {
      open()
      writeAll()
      expect(screen.queryByText('form.over_a_year')).toBeNull()
      write(day(), yearsFromNow(-2))
      expect(screen.getByRole('status').textContent).toBe('form.over_a_year')

      press('common.save')
      await waitFor(() => expect(onCreate).toHaveBeenCalledWith(
        expect.objectContaining({ prescription_date: yearsFromNow(-2) }), expect.any(String)))
    })

    it.each([
      ['an old one', yearsFromNow(-2)],
      ['one that was saved ahead', yearsFromNow(1)],
    ])('is left alone when something else is corrected in %s', async (_name, prescription_date) => {
      open({ kind: 'edit', prescription: { ...saved, prescription_date } as Prescription })
      expect(screen.queryByText('form.over_a_year')).toBeNull()
      write(input('fields.diagnosis'), 'Gingivitis')
      press('common.save')

      await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))
      expect(onUpdate.mock.calls[0][1]).toMatchObject({ diagnosis: 'Gingivitis' })
      expect(onUpdate.mock.calls[0][1]).not.toHaveProperty('prescription_date')
    })
  })

  it('takes the person to the first field that is wrong, with its message', async () => {
    open()
    press('common.save')
    const patient = screen.getByRole('group', { name: 'fields.patient' })
    await waitFor(() => expect(patient.contains(document.activeElement)).toBe(true))
    expect(within(patient).getByText('prescriptions.errors.patient_required')).toBeTruthy()

    writeAll()
    write(input('fields.prescriber_name'), ' ')
    write(medication(1).getByRole('textbox', { name: 'fields.dosage' }), '')
    press('common.save')
    await waitFor(() => expect(document.activeElement).toBe(input('fields.prescriber_name')))

    write(input('fields.prescriber_name'), 'Dra. Uno')
    press('common.save')
    await waitFor(() => expect(document.activeElement).toBe(medication(1).getByRole('textbox', { name: 'fields.dosage' })))
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('keeps the other medications when one in the middle is removed', () => {
    open()
    press('actions.add_medication')
    press('actions.add_medication')
    writeMedication(1, 'Uno')
    writeMedication(2, 'Dos')
    writeMedication(3, 'Tres')

    fireEvent.click(medication(2).getByRole('button', { name: 'actions.remove_medication' }))
    expect(names()).toEqual(['Uno', 'Tres'])

    fireEvent.click(medication(1).getByRole('button', { name: 'actions.remove_medication' }))
    expect(names()).toEqual(['Tres'])
    expect(screen.queryByRole('button', { name: 'actions.remove_medication' })).toBeNull()
  })

  it('leaves the keyboard in the medication that took the place of the one removed', async () => {
    open()
    press('actions.add_medication')
    press('actions.add_medication')
    writeMedication(2, 'Dos')
    writeMedication(3, 'Tres')
    const remove = (number: number) => {
      const button = medication(number).getByRole('button', { name: 'actions.remove_medication' })
      button.focus()
      fireEvent.click(button)
    }
    const isIn = (number: number) => waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('group', { name: `fields.medication ${number}` })))

    remove(2)
    await isIn(2)
    expect(names()).toEqual(['', 'Tres'])

    remove(2)
    await isIn(1)
  })

  it('asks before closing only when something was written', () => {
    open()
    press('common.cancel')
    expect(onClose).toHaveBeenCalledTimes(1)

    write(input('fields.diagnosis'), 'Caries')
    press('common.cancel')
    expect(onClose).toHaveBeenCalledTimes(1)

    press('keepEditing')
    expect(input('fields.diagnosis').value).toBe('Caries')

    press('common.cancel')
    press('confirm')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('says that the patients could not be loaded, and tries again', () => {
    open({ kind: 'create' }, { ...patients, options: [], failed: true })
    expect(screen.getByRole('alert').textContent).toContain('prescriptions.errors.patients_not_loaded')
    press('treatments.retry')
    expect(reload).toHaveBeenCalledTimes(2)
  })
})

describe('correcting a prescription', () => {
  it('opens with what is saved, and with its patient even if the list does not have it', () => {
    open({ kind: 'edit', prescription: saved })

    expect(names()).toEqual(['Amoxicilina', 'Ibuprofeno'])
    expect(input('fields.diagnosis').value).toBe('Pulpitis')
    expect(within(screen.getByRole('group', { name: 'fields.patient' })).getByRole('button', { name: 'Eva' })).toBeTruthy()
  })

  it('sends only what changed, also when it was the wrong patient', async () => {
    open({ kind: 'edit', prescription: saved })
    press('Luis')
    write(input('fields.diagnosis'), 'Gingivitis')
    press('common.save')

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onUpdate).toHaveBeenCalledWith('rx-1', {
      patient_id: 'p2', diagnosis: 'Gingivitis', seen: [{ patient_id: 'p9', diagnosis: 'Pulpitis' }],
    })
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('shows what somebody else corrected, and keeps everything typed to save it after looking', async () => {
    const corrected = [{ id: 'i3', medication_name: 'Amoxicilina', medication_strength: '500 mg', dosage: '2', frequency: 'Cada 12 horas' }]
    onUpdate.mockResolvedValueOnce({ ok: false, changed: { diagnosis: 'Absceso', items: corrected } } as PrescriptionSaveResult)
    open({ kind: 'edit', prescription: saved })
    write(input('fields.diagnosis'), 'Gingivitis')
    write(medication(1).getByRole('textbox', { name: 'fields.dosage' }), '3')
    press('common.save')

    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toContain('Absceso')
    expect(notice.textContent).toContain('Amoxicilina 500 mg, 2, Cada 12 horas')
    expect(input('fields.diagnosis').value).toBe('Gingivitis')
    expect(names()).toEqual(['Amoxicilina', 'Ibuprofeno'])

    press('common.save')
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onUpdate.mock.calls[1][1]).toMatchObject({
      diagnosis: 'Gingivitis',
      items: [{ medication_name: 'Amoxicilina', dosage: '3' }, { medication_name: 'Ibuprofeno' }],
      seen: [{ diagnosis: 'Absceso', items: [{ medication_name: 'Amoxicilina', dosage: '2' }] }],
    })
  })

  it('says whose it is now when somebody else corrected the patient, and leaves it that way', async () => {
    onUpdate.mockResolvedValueOnce({ ok: false, changed: { patient_id: 'p2' } })
    open({ kind: 'edit', prescription: saved })
    write(medication(1).getByRole('textbox', { name: 'fields.dosage' }), '3')
    press('common.save')

    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toContain('Luis')
    expect(notice.textContent).toContain('checkPatient')
    expect(notice.textContent).not.toContain('keep')

    press('common.save')
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    const changes = onUpdate.mock.calls[1][1] as any
    expect(changes).toMatchObject({ items: [{ dosage: '3' }, {}], seen: [{ patient_id: 'p2' }] })
    expect(changes).not.toHaveProperty('patient_id')
  })

  it('keeps the patient that this person chose, whoever somebody else put there', async () => {
    onUpdate.mockResolvedValueOnce({ ok: false, changed: { patient_id: 'p1' } })
    open({ kind: 'edit', prescription: saved })
    press('Luis')
    press('common.save')
    await screen.findByRole('alert')

    press('common.save')
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onUpdate.mock.calls[1][1]).toEqual({ patient_id: 'p2', seen: [{ patient_id: 'p1' }] })
  })

  it('leaves the medicines alone when only the notes changed meanwhile', async () => {
    onUpdate.mockResolvedValueOnce({ ok: false, changed: { notes: 'Alergia' } })
    open({ kind: 'edit', prescription: saved })
    write(input('fields.notes'), 'Con comida')
    press('common.save')
    expect((await screen.findByRole('alert')).textContent).toContain('Alergia')

    press('common.save')
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onUpdate.mock.calls[1][1]).toEqual({ notes: 'Con comida', seen: [{ patient_id: 'p9', notes: 'Alergia' }] })
  })

  it('sends again the dose that was there, when the answer to a wrong one got lost', async () => {
    onUpdate.mockResolvedValueOnce({ ok: false, isLost: true })
    open({ kind: 'edit', prescription: saved })
    const dose = () => medication(1).getByRole<HTMLInputElement>('textbox', { name: 'fields.dosage' })
    const before = dose().value
    write(dose(), '8 mg')
    press('common.save')
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))

    write(dose(), before)
    press('common.save')
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    const { items, seen } = onUpdate.mock.calls[1][1] as any
    expect(items[0].dosage).toBe(before)
    expect(seen.map((known: any) => known.items[0].dosage)).toEqual([before, '8 mg'])
  })

  it('closes without asking the server when nothing changed', async () => {
    open({ kind: 'edit', prescription: saved })
    press('common.save')

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onUpdate).not.toHaveBeenCalled()
  })
})
