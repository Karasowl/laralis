import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PatientOrigins } from '@/hooks/use-patients'
import type { Patient } from '@/lib/types'
import { PatientDialog, type PatientDialogTarget } from './PatientDialog'

let origins: Partial<PatientOrigins>
vi.mock('@/hooks/use-patients', () => ({
  usePatientOrigins: () => ({ campaigns: [], platforms: [], status: 'ready', ...origins }),
}))

const onClose = vi.fn()
const onCreate = vi.fn()
const onUpdate = vi.fn()
const patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba', email: 'ana@laralis.test' } as unknown as Patient

const field = (name: string) => document.getElementById(`patient-${name}`) as HTMLInputElement
const write = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })

const save = () => fireEvent.click(screen.getByRole('button', { name: 'common.save' }))

const dialog = (target: PatientDialogTarget | null) => (
  <PatientDialog
    target={target} onClose={onClose} patients={[]} canCreateCampaigns={false} onCreate={onCreate} onUpdate={onUpdate}
  />
)

async function open(target: PatientDialogTarget = { patient }) {
  const view = render(dialog(target))
  await screen.findByRole('dialog')
  return view
}

beforeEach(() => {
  vi.resetAllMocks()
  origins = {}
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

  describe('when somebody else has that name', () => {
    const others = [{ name: 'José Pérez', phone: '7221234567' }, { name: 'Jose Perez', phone: '' }]
    const taken = { ok: false, code: 'DUPLICATE_PATIENT_NAME', sameName: others }
    const question = () => screen.findByRole('dialog', { name: 'same_name.title' })
    const answer = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }) })
    afterEach(() => { vi.useRealTimers() })
    /** What a person takes to read the question */
    const read = () => vi.advanceTimersByTime(1000)

    it('shows their phones, and saves the new one as another person', async () => {
      onCreate.mockResolvedValueOnce(taken).mockResolvedValueOnce({ ok: true })
      await open({})
      write('first_name', 'Jose')
      write('last_name', 'Perez')
      save()

      const text = (await question()).textContent
      expect(text).toContain('José Pérez7221234567')
      expect(text).toContain('Jose Perezno_phone')
      expect(onClose).not.toHaveBeenCalled()

      read()
      answer('same_name.save')
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      const [[first, firstId], [second, secondId]] = onCreate.mock.calls
      expect(second).toEqual({ ...first, allow_same_name: true })
      expect([firstId, secondId]).toEqual([expect.any(String), firstId])
    })

    it('goes back to the form as it was, without saving', async () => {
      onUpdate.mockResolvedValue(taken)
      await open()
      write('last_name', 'Perez')
      save()
      await question()
      read()
      answer('same_name.back')

      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'same_name.title' })).toBeNull())
      expect(field('last_name').value).toBe('Perez')
      expect(onUpdate.mock.calls).toEqual([['p1', { last_name: 'Perez' }]])
      expect(onClose).not.toHaveBeenCalled()
    })

    it('does not take the second touch of a hurry as the answer', async () => {
      onUpdate.mockResolvedValue(taken)
      await open()
      write('last_name', 'Perez')
      save()
      await question()
      await act(async () => answer('same_name.save'))

      expect(onUpdate).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog', { name: 'same_name.title' })).not.toBeNull()
    })

    it('can be tried again from the question when its answer got lost', async () => {
      onUpdate.mockResolvedValueOnce(taken).mockResolvedValueOnce({ ok: false, isLost: true }).mockResolvedValueOnce({ ok: true })
      await open()
      write('last_name', 'Perez')
      save()
      await question()
      read()
      answer('same_name.save')
      await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(2))
      await act(async () => {})
      expect(onClose).not.toHaveBeenCalled()

      answer('same_name.save')
      await waitFor(() => expect(onClose).toHaveBeenCalled())
      expect(onUpdate).toHaveBeenLastCalledWith('p1', { last_name: 'Perez', allow_same_name: true })
    })

    it('says in the form what else is wrong', async () => {
      onUpdate.mockResolvedValueOnce(taken).mockResolvedValueOnce({
        ok: false, code: 'DUPLICATE_PATIENT_EMAIL', fieldError: { field: 'email', message: 'patients.errors.duplicate_email' },
      })
      await open()
      write('last_name', 'Perez')
      save()
      await question()
      read()
      answer('same_name.save')

      expect(await screen.findByText('patients.errors.duplicate_email')).toBeDefined()
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'same_name.title' })).toBeNull())
    })
  })

  it('does not make up a last name to correct the phone of whoever never gave one', async () => {
    onUpdate.mockResolvedValue({ ok: true })
    await open({ patient: { id: 'p2', first_name: 'Madonna', last_name: null } as unknown as Patient })
    write('phone', '7221234567')
    save()

    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('p2', { phone: '7221234567' }))
  })

  it.each([
    ['a new patient', {}, onCreate],
    ['one who was already there', { patient }, onUpdate],
  ])('does not take a first visit that is still to come from %s', async (_name, target, onSave) => {
    onSave.mockResolvedValue({ ok: true })
    await open(target)
    write('first_name', 'Eva')
    write('last_name', 'Sol')
    write('first_visit_date', '2085-03-10')
    save()
    expect(await screen.findByText('patients.errors.first_visit_date_invalid')).toBeDefined()
    expect(onSave).not.toHaveBeenCalled()

    write('first_visit_date', '')
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
  })

  describe('of an old record that breaks the rules of today', () => {
    const old = { ...patient, last_name: ' ', birth_date: '2085-03-10', first_visit_date: '2085-04-10' } as Patient

    it('corrects the phone, and sends only the phone', async () => {
      onUpdate.mockResolvedValue({ ok: true })
      await open({ patient: old })
      write('phone', '7221234567')
      save()

      await waitFor(() => expect(onClose).toHaveBeenCalled())
      expect(onUpdate.mock.calls).toEqual([['p1', { phone: '7221234567' }]])
    })

    it('still refuses what is written wrong now', async () => {
      await open({ patient: old })
      write('birth_date', '2086-03-10')
      save()

      expect(await screen.findByText('patients.errors.birth_date_invalid')).toBeDefined()
      expect(onUpdate).not.toHaveBeenCalled()
    })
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

  describe('with a campaign that takes long to be created', () => {
    const cameFrom = (campaign_id: string, id: string) => ({ ...patient, id, acquisition_type: 'campaign', campaign_id }) as Patient
    let arrive: (campaign: { id: string; name: string }) => void

    const addCampaign = () => {
      fireEvent.click(screen.getByRole('button', { name: 'patients.create_new_campaign' }))
      fireEvent.change(document.getElementById('new-campaign-name')!, { target: { value: 'Marzo' } })
      fireEvent.change(document.getElementById('new-campaign-platform')!, { target: { value: 'fb' } })
      fireEvent.click(screen.getByRole('button', { name: 'common.create' }))
    }

    beforeEach(() => {
      onUpdate.mockResolvedValue({ ok: true })
      origins = {
        campaigns: [{ id: 'c1', name: 'Enero', is_active: true }, { id: 'c2', name: 'Febrero', is_active: true }],
        platforms: [{ id: 'fb', name: 'facebook' }],
        createCampaign: () => new Promise((resolve) => { arrive = resolve }),
      }
      vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    })
    afterEach(() => vi.unstubAllGlobals())

    it('chooses it for the patient it was created from', async () => {
      await open({ patient: cameFrom('c1', 'p1') })
      addCampaign()
      await act(async () => arrive({ id: 'c3', name: 'Marzo' }))
      save()

      await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('p1', expect.objectContaining({ campaign_id: 'c3' })))
    })

    // The reports of what each campaign brought come from here
    it('does not give it to the patient that is open by then', async () => {
      const { rerender } = await open({ patient: cameFrom('c1', 'p1') })
      addCampaign()
      rerender(dialog(null))
      rerender(dialog({ patient: cameFrom('c2', 'p2') }))
      await act(async () => arrive({ id: 'c3', name: 'Marzo' }))
      write('phone', '7221234567')
      save()

      await waitFor(() => expect(onUpdate).toHaveBeenCalled())
      expect(onUpdate.mock.calls).toEqual([['p2', { phone: '7221234567' }]])
    })

    it.each([
      ['another campaign', async () => {
        fireEvent.click(within(document.getElementById('patient-campaign_id')!).getByRole('combobox'))
        fireEvent.click(await screen.findByRole('option', { name: 'Febrero' }))
      }, { campaign_id: 'c2' }],
      ['that it is not known', async () => {
        fireEvent.click(screen.getByRole('button', { name: 'patients.acquisition.not_recorded' }))
      }, { acquisition_type: null }],
    ])('does not take the place of %s, when that is what was chosen meanwhile', async (_name, choose, expected) => {
      await open({ patient: cameFrom('c1', 'p1') })
      addCampaign()
      await choose()
      await act(async () => arrive({ id: 'c3', name: 'Marzo' }))
      save()

      await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('p1', expect.objectContaining(expected)))
      // It was added, and one more touch would add it again
      expect(document.getElementById('new-campaign-name')).toBeNull()
    })
  })
})
