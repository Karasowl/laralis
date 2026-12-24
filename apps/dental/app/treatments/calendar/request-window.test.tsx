import type { ReactNode } from 'react'
import { fireEvent, screen, within } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  TEXTS, check, json, open, openWindow, press, request, server, settle, startServer, stopServer,
} from './requests.test-helper'

vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'c1', name: 'Clínica Prueba' } }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', async () => (await import('./requests.test-helper')).fakeNavigation)
vi.mock('next-intl', () => ({
  useLocale: () => 'es',
  useTranslations: (namespace?: string) => (key: string, values?: object) =>
    [namespace, key].filter(Boolean).join('.') + (values ? ` ${Object.values(values).join(' ')}` : ''),
}))

beforeEach(startServer)
afterEach(stopServer)

const confirmButton = () => screen.getByRole('button', { name: 'common.confirm' })

describe('the window of a request', () => {
  it('says who asked, for what, how to reach them and what they wrote', async () => {
    await open()
    const { textContent } = await openWindow()

    for (const text of ['Rosa1 Meza', 'lunes, 28 de diciembre', '10:00 10:45', 'Limpieza', '$600', '55 1234 5678', 'rosa@ejemplo.test', 'Me duele una muela']) {
      expect(textContent).toContain(text)
    }
    expect(screen.getByRole('link', { name: /actions.call/ }).getAttribute('href')).toContain('5512345678')
    expect(screen.getByRole('link', { name: /whatsapp/ }).getAttribute('href')).toContain('wa.me/525512345678')
    // Nobody sends anything to the patient, and the screen does not promise it
    expect(textContent).toContain(`${TEXTS}.noMessage`)
  })

  it.each([
    [{ price_cents: 60000, current_price_cents: 70000 }, '$600.00', '$700.00'],
    [{ price_cents: 0, current_price_cents: 70000 }, '$0.00', '$700.00'],
    [{ price_cents: 60000, current_price_cents: null }, '$600.00', null],
    [{ price_cents: 0, current_price_cents: null }, null, null],
  ])('explains a price that is not the one of today (%o)', async (prices, asked, today) => {
    server.requests = [request('1', '2026-12-28', '10:00', prices)]
    await open()
    const { textContent } = await openWindow()

    if (asked) expect(textContent).toContain(asked)
    else expect(textContent).not.toContain('$')
    if (today) expect(textContent).toContain(`${TEXTS}.quotedPrice ${today}`)
    else expect(textContent).not.toContain('quotedPrice')
  })

  it('waits to know if the hour is free before it lets anybody confirm', async () => {
    let arrive = () => {}
    server.answerCheck = () => new Promise((resolve) => { arrive = () => resolve(check()) })
    await open()
    await openWindow()
    await press('common.confirm')
    expect(server.sent).toEqual([])

    arrive()
    await settle()
    await press('common.confirm')
    expect(server.sent).toMatchObject([{ id: '1', action: 'confirm', clinic_id: 'c1' }])
  })

  it('says who has the hour and does not let anybody confirm over them', async () => {
    server.answerCheck = async () => check({
      conflicts: [{ appointmentId: 't9', startTime: '10:15:00', endTime: '10:45', patientName: 'Ana Prueba', serviceName: 'Resina', overlapMinutes: 30 }],
    })
    await open()
    const { textContent } = await openWindow()
    expect(textContent).toContain('10:15 Ana Prueba (Resina)')

    await press('common.confirm')
    expect(server.sent).toEqual([])
  })

  it('warns that the profit will look too high while the clinic has no costs, and lets them confirm', async () => {
    server.answerCheck = async () => check({ costs_missing: true })
    await open()
    const { textContent } = await openWindow()
    expect(textContent).toContain(`${TEXTS}.check.costsHelp`)
    expect(screen.getAllByRole('link', { name: /time.title|fixedCosts.title/ }).map((link) => link.getAttribute('href')))
      .toEqual(['/time', '/fixed-costs'])

    await press('common.confirm')
    expect(server.sent).toHaveLength(1)
  })

  it('warns whoever can not fill in the costs too, without sending them to a screen that they can not open', async () => {
    server.permissions = { workspaceRole: 'viewer', clinicRole: 'receptionist', permissions: { 'treatments.view': true, 'treatments.create': true, 'patients.view': true } }
    server.answerCheck = async () => check({ costs_missing: true })
    await open()

    expect((await openWindow()).textContent).toContain(`${TEXTS}.check.costsHelp`)
    expect(screen.queryByRole('link', { name: /time.title|fixedCosts.title/ })).toBeNull()
  })

  it('says nothing of the costs when it can not be confirmed anyway', async () => {
    server.answerCheck = async () => check({
      costs_missing: true,
      conflicts: [{ appointmentId: 't9', startTime: '10:15', endTime: '10:45', patientName: 'Ana Prueba', serviceName: 'Resina', overlapMinutes: 30 }],
    })
    await open()
    expect((await openWindow()).textContent).not.toContain('costs')
  })

  it('lets the clinic choose between two requests for the same hour', async () => {
    server.answerCheck = async () => check({
      conflicts: [{ appointmentId: 'public_booking:2', startTime: '10:15', endTime: '11:00', patientName: 'Otra Persona', serviceName: 'Resina', overlapMinutes: 30 }],
    })
    await open()
    expect((await openWindow()).textContent).toContain(`${TEXTS}.check.asked`)

    await press('common.confirm')
    expect(server.sent).toHaveLength(1)
  })

  it('lets them confirm when the hour could not be checked, because the server looks again', async () => {
    server.answerCheck = async () => json({ error: 'boom' }, 500)
    await open()
    expect((await openWindow()).textContent).toContain(`${TEXTS}.check.failed`)

    await press('common.confirm')
    expect(server.sent).toHaveLength(1)
  })

  it('only offers to reject the one whose hour passed, without asking who has it', async () => {
    server.requests = [request('1', '2026-12-23', '10:00', { is_over: true })]
    await open()
    const { textContent } = await openWindow()

    expect(textContent).toContain(`${TEXTS}.check.over`)
    expect(screen.queryByRole('button', { name: 'common.confirm' })).toBeNull()
    expect(screen.getByRole('button', { name: `${TEXTS}.reject` })).toBeTruthy()
    expect(server.asked).not.toContain('/api/bookings/1')
  })

  it('gives the cursor back to the request that opened it', async () => {
    await open()
    const [chip] = screen.getAllByRole('button', { name: /Rosa1/ })
    fireEvent.keyDown(await openWindow(), { key: 'Escape' })
    await settle()

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(chip)
  })
})

describe('answering', () => {
  it('confirms once although it is touched twice, and the appointment takes the place of the request', async () => {
    await open()
    await openWindow()
    const button = confirmButton()
    fireEvent.click(button)
    fireEvent.click(button)
    await settle()

    expect(server.sent).toHaveLength(1)
    expect(toast.success).toHaveBeenCalledWith(`${TEXTS}.result.confirmed`, {
      description: `${TEXTS}.result.confirmedDetail Rosa1 Meza 28 de diciembre 10:00`,
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: /Rosa1/ })).toBeNull()
    expect(document.querySelectorAll('a[href="/treatments?edit=1"]').length).toBeGreaterThan(0)
  })

  it('asks before rejecting, and then lets the hour go', async () => {
    await open()
    await openWindow()
    await press(`${TEXTS}.reject`)
    expect(server.sent).toEqual([])
    const question = screen.getByRole('alertdialog')
    expect(question.textContent).toContain(`${TEXTS}.rejectTitle Rosa1 Meza`)
    expect(question.textContent).toContain(`${TEXTS}.rejectDescription`)

    const button = within(question).getByRole('button', { name: `${TEXTS}.reject` })
    fireEvent.click(button)
    fireEvent.click(button)
    await settle()
    expect(server.sent).toMatchObject([{ id: '1', action: 'reject' }])
    expect(toast.success).toHaveBeenCalledWith(`${TEXTS}.result.rejected`, { description: `${TEXTS}.result.rejectedDetail` })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.textContent).not.toContain('Rosa1')
  })

  it.each(['t9', 'public_booking:2'])('does not say that the hour is free when %s has it', async (appointmentId) => {
    server.answerCheck = async () => check({
      conflicts: [{ appointmentId, startTime: '10:15', endTime: '10:45', patientName: 'Ana Prueba', serviceName: 'Resina', overlapMinutes: 30 }],
    })
    await open()
    await openWindow()
    await press(`${TEXTS}.reject`)
    const question = screen.getByRole('alertdialog')
    expect(question.textContent).toContain(`${TEXTS}.rejectTakenDescription`)

    await press(`${TEXTS}.reject`, question)
    expect(vi.mocked(toast.success).mock.calls).toEqual([[`${TEXTS}.result.rejected`, undefined]])
  })

  it('goes back to the request when the person thinks better of rejecting it', async () => {
    await open()
    await openWindow()
    await press(`${TEXTS}.reject`)
    await press('common.cancel')

    expect(server.sent).toEqual([])
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('dialog').textContent).toContain('Rosa1 Meza')
  })

  it.each([
    ['the connection was lost', () => { throw new TypeError('Failed to fetch') }, 'treatments.errors.connectionLost'],
    ['the hour was taken a moment ago', () => json({ error: 'appointment_conflict', conflicts: [] }, 409), `${TEXTS}.errors.taken`],
    ['its hour passed meanwhile', () => json({ error: 'booking_time_passed' }, 409), `${TEXTS}.errors.over`],
    ['its service was deleted', () => json({ error: 'service_not_found' }, 404), `${TEXTS}.errors.serviceGone`],
    ['the session ended', () => json({ error: 'Unauthorized' }, 401), 'treatments.errors.sessionEnded'],
    ['the permission was taken away', () => json({ error: 'Forbidden' }, 403), 'connection.forbidden'],
    ['the server failed', () => new Response('<html>', { status: 502 }), 'connection.server'],
  ])('stays open to try again when %s', async (_case, fail, reason) => {
    const works = server.answerChange
    server.answerChange = async () => fail()
    await open()
    await openWindow()
    await press('common.confirm')
    expect(screen.getByRole('alert').textContent).toBe(reason)

    server.answerChange = works
    await press('common.confirm')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(toast.success).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['confirmed', `${TEXTS}.result.alreadyConfirmed`],
    ['rejected', `${TEXTS}.result.alreadyRejected`],
  ])('says that somebody else %s it, and takes it away', async (status, message) => {
    server.answerChange = async () => {
      server.requests = []
      return json({ error: 'already_answered', booking_status: status }, 409)
    }
    await open()
    await openWindow()
    await press('common.confirm')

    expect(toast.info).toHaveBeenCalledWith(message)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.textContent).not.toContain('Rosa1')
  })

  it('closes by itself when somebody else answered it while it was open', async () => {
    server.answerCheck = async () => check({ status: 'rejected' })
    await open()
    server.requests = []
    await press(/10:00 ?Rosa1/)

    expect(vi.mocked(toast.info).mock.calls).toEqual([[`${TEXTS}.result.alreadyRejected`]])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('leaves the list open to go on with the next one', async () => {
    server.requests = [request('1', '2026-12-28', '10:00'), request('2', '2027-03-05', '10:00')]
    await open()
    await press(/toConfirm 2/)
    await press(/Rosa1/, screen.getByRole('dialog'))
    await press('common.confirm')

    const list = screen.getByRole('dialog')
    expect(within(list).queryByText('Rosa1 Meza')).toBeNull()
    expect(within(list).getByText('Rosa2 Meza')).toBeTruthy()
  })
})

describe('whose appointment it is', () => {
  const maria = { id: 'maria', name: 'María López', phone: '55 1234 5678', email: null, appointments: 2, last_appointment: '2026-02-10' }
  const twin = { id: 'twin', name: 'Maria Lopez', phone: null, email: 'mary@ejemplo.test', appointments: 0, last_appointment: null }
  const option = (name: RegExp) => screen.getByRole('button', { name })

  beforeEach(() => { server.answerCheck = async () => check({ patients: [maria, twin] }) })

  it('is not asked when the app knows it', async () => {
    server.answerCheck = async () => check()
    await open()
    expect((await openWindow()).textContent).not.toContain(`${TEXTS}.patient.title`)

    await press('common.confirm')
    expect(server.sent).toEqual([{ id: '1', action: 'confirm', clinic_id: 'c1' }])
  })

  it('is asked with what tells one record from the other, and suggests without choosing', async () => {
    await open()
    await openWindow()

    expect(screen.getByRole('group').textContent).toContain(`${TEXTS}.patient.title`)
    expect(option(/María López/).textContent).toContain(`55 1234 5678\n${TEXTS}.patient.history 2 10 de febrero de 2026`)
    expect(option(/Maria Lopez/).textContent).toContain(`mary@ejemplo.test\n${TEXTS}.patient.history 0`)
    expect(option(/patient.new/).textContent).toContain('Rosa1 Meza')
    for (const name of [/María López/, /Maria Lopez/, /patient.new/]) expect(option(name).getAttribute('aria-pressed')).toBe('false')
  })

  it('has to be chosen before confirming, and the cursor goes there', async () => {
    await open()
    await openWindow()
    await press('common.confirm')

    expect(server.sent).toEqual([])
    expect(screen.getByRole('group').textContent).toContain(`${TEXTS}.patient.needed`)
    expect(document.activeElement).toBe(option(/María López/))

    await press(/Maria Lopez/)
    expect(screen.getByRole('group').textContent).not.toContain(`${TEXTS}.patient.needed`)
    await press('common.confirm')
    expect(server.sent).toMatchObject([{ action: 'confirm', patient_id: 'twin' }])
  })

  it('can be somebody new', async () => {
    await open()
    await openWindow()
    await press(/patient.new/)
    await press('common.confirm')

    expect(server.sent).toMatchObject([{ action: 'confirm', patient_id: null }])
  })

  it('is asked again when the chosen record was deleted meanwhile', async () => {
    const works = server.answerChange
    server.answerChange = async () => {
      server.answerCheck = async () => check({ patients: [maria] })
      return json({ error: 'patient_choice_needed' }, 409)
    }
    await open()
    await openWindow()
    await press(/Maria Lopez/)
    await press('common.confirm')
    expect(screen.getByRole('alert').textContent).toBe(`${TEXTS}.errors.choosePatient`)
    expect(screen.queryByRole('button', { name: /Maria Lopez/ })).toBeNull()

    server.answerChange = works
    await press('common.confirm')
    expect(server.sent).toHaveLength(1)
    await press(/María López/)
    await press('common.confirm')
    expect(server.sent[1]).toMatchObject({ patient_id: 'maria' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not matter to reject it, nor while the hour is of somebody else', async () => {
    server.answerCheck = async () => check({
      patients: [maria],
      conflicts: [{ appointmentId: 't9', startTime: '10:15', endTime: '10:45', patientName: 'Ana Prueba', serviceName: 'Resina', overlapMinutes: 30 }],
    })
    await open()
    await openWindow()
    expect(screen.queryByRole('group')).toBeNull()

    await press(`${TEXTS}.reject`)
    await press(`${TEXTS}.reject`, screen.getByRole('alertdialog'))
    expect(server.sent).toEqual([{ id: '1', action: 'reject', clinic_id: 'c1' }])
  })
})
