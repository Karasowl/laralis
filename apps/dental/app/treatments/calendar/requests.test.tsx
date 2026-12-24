import type { ReactNode } from 'react'
import { act, cleanup, screen, within } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  TEXTS, appointment, goTo, json, open, openWindow, press, request, server, settle, startServer, stopServer,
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

describe('where the requests are seen', () => {
  it.each(['month', 'week', 'day'])('shows them in the %s view as something else than an appointment', async (view) => {
    server.treatments = [appointment('9', '2026-12-28', '12:00')]
    await open(`?view=${view}&date=2026-12-28`)

    const [shown] = screen.getAllByRole('button', { name: /Rosa1/ })
    expect(shown.textContent).toContain('treatments.calendar.status.request')
    expect(document.querySelector('a[href*="edit=1"]')).toBeNull()
    expect(document.querySelectorAll('a[href="/treatments?edit=9"]').length).toBeGreaterThan(0)
  })

  it('counts them apart from the appointments of the day', async () => {
    server.treatments = [appointment('9', '2026-12-28', '12:00')]
    await open()

    expect(screen.getByRole('button', { name: /lunes, 28 de diciembre, .*appointmentsCount 1, .*toConfirm 1$/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /martes, 29 de diciembre, .*appointmentsCount 0$/ })).toBeTruthy()
  })

  it('lists all of them, the ones of other months too, and the ones that passed at the end', async () => {
    server.requests = [
      request('past', '2025-11-03', '12:30', { is_over: true }),
      request('march', '2027-03-05', '10:00'),
      request('yesterday', '2026-12-23', '10:00', { is_over: true }),
      request('later', '2026-12-28', '16:00'),
      request('soon', '2026-12-28', '09:00'),
    ]
    await open()
    await press(/toConfirm 5/)

    const names = within(screen.getByRole('dialog')).getAllByText(/^Rosa/).map(({ textContent }) => textContent)
    expect(names).toEqual(['Rosasoon Meza', 'Rosalater Meza', 'Rosamarch Meza', 'Rosayesterday Meza', 'Rosapast Meza'])
  })

  it('says nothing about them while there are none', async () => {
    server.requests = []
    await open()

    expect(document.body.textContent).not.toContain(TEXTS)
    expect(document.body.textContent).not.toContain('status.request')
  })

  it('still shows the calendar when they can not be read, and says that they are missing', async () => {
    server.treatments = [appointment('9', '2026-12-28', '12:00')]
    server.answerList = async () => json({ error: 'boom' }, 500)
    await open()
    expect(document.querySelector('a[href="/treatments?edit=9"]')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain(`${TEXTS}.loadFailed`)

    server.answerList = async () => json({ data: server.requests })
    await press('connection.retry')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getAllByRole('button', { name: /Rosa1/ }).length).toBeGreaterThan(0)
  })
})

describe('the notice of a new request', () => {
  it('leads to that request, with the calendar on its day', async () => {
    server.requests = [request('1', '2026-12-28', '10:00'), request('2', '2027-03-05', '10:00')]
    await open('?booking=2')

    expect(screen.getByRole('dialog').textContent).toContain('Rosa2 Meza')
    expect(window.location.search).toBe('?date=2027-03-05')
  })

  it('works again for who already has the calendar open', async () => {
    await open()
    server.requests = [...server.requests, request('new', '2027-03-05', '10:00')]
    act(() => goTo('?booking=new'))
    await settle()

    expect(screen.getByRole('dialog').textContent).toContain('Rosanew Meza')
  })

  it('says so when nobody has to answer it any more', async () => {
    await open('?booking=other')

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(vi.mocked(toast.info).mock.calls).toEqual([[`${TEXTS}.result.gone`, { description: `${TEXTS}.result.goneDetail` }]])
    expect(window.location.search).toBe('')
  })
})

describe('what each person can do', () => {
  it('shows it without its answers to whoever may only look', async () => {
    server.permissions = { workspaceRole: 'viewer', clinicRole: 'viewer', permissions: { 'treatments.view': true, 'patients.view': true } }
    await open()
    const { textContent } = await openWindow()

    expect(textContent).toContain('Rosa1 Meza')
    expect(textContent).toContain(`${TEXTS}.cannotAnswer`)
    expect(screen.queryByRole('button', { name: 'common.confirm' })).toBeNull()
    expect(screen.queryByRole('button', { name: `${TEXTS}.reject` })).toBeNull()
    expect(server.asked).not.toContain('/api/bookings/1')
  })

  it('offers both answers to whoever may schedule, although they may not change appointments', async () => {
    server.permissions = { workspaceRole: 'viewer', clinicRole: 'receptionist', permissions: { 'treatments.view': true, 'treatments.create': true, 'patients.view': true } }
    await open()
    await openWindow()

    expect(screen.getByRole('button', { name: 'common.confirm' })).toBeTruthy()
    expect(screen.getByRole('button', { name: `${TEXTS}.reject` })).toBeTruthy()
  })

  it('tells a contact that may not be seen from one that was not left', async () => {
    server.requests = [request('1', '2026-12-28', '10:00', { patient_phone: null, patient_email: null })]
    await open()
    expect((await openWindow()).textContent).toContain(`${TEXTS}.noContact`)
    cleanup()

    server.permissions = { workspaceRole: 'viewer', clinicRole: 'custom', permissions: { 'treatments.view': true, 'treatments.create': true } }
    await open()
    expect((await openWindow()).textContent).toContain(`${TEXTS}.contactHidden`)
  })
})
