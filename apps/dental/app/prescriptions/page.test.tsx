import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PrescriptionsPage from './page'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), loading: vi.fn() } }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: { id: 'clinic-1' } }) }))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: 'clinic-1' } }) }))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => children }))
vi.mock('@/components/ui/select-with-create', () => ({ SelectWithCreate: () => null }))

const active = {
  id: 'rx-1',
  patient_id: 'p1',
  patient: { id: 'p1', first_name: 'Ana', last_name: null },
  prescription_number: '2026-00001',
  prescription_date: '2026-12-01',
  prescriber_name: 'Dra. Uno',
  diagnosis: 'Pulpitis',
  notes: 'Avisar si hay fiebre',
  pharmacy_notes: 'No cambiar por otra marca',
  status: 'active',
  items: [
    { id: 'i2', medication_name: 'Ibuprofeno', dosage: '1 tableta', frequency: 'Cada 8 horas', sort_order: 1 },
    { id: 'i1', medication_name: 'Amoxicilina', dosage: '1 cápsula', frequency: 'Cada 6 horas', quantity: '21', sort_order: 0 },
  ],
}
const cancelled = { ...active, id: 'rx-2', prescription_number: '2026-00002', status: 'cancelled', patient: null }

let listAnswer: () => Response
let changeAnswer: () => Response
let permissionsAnswer: () => Response | Promise<Response>
/** What the list asked the server for, each time */
const listQueries: string[] = []
const changes: Array<{ method: string; path: string; body: unknown }> = []

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  changes.length = 0
  listQueries.length = 0
  listAnswer = () => new Response(JSON.stringify({ data: [active, cancelled] }))
  changeAnswer = () => new Response(JSON.stringify({ data: {} }))
  permissionsAnswer = () => new Response(JSON.stringify({ workspaceRole: 'owner', clinicRole: null, permissions: {} }))
  Element.prototype.scrollIntoView = vi.fn()
  window.history.replaceState(null, '', '/prescriptions')
  vi.stubGlobal('fetch', vi.fn(async (address: string, init: RequestInit = {}) => {
    const { method = 'GET', body } = init
    const { pathname: path, search } = new URL(address, 'http://localhost')
    if (path === '/api/permissions/my') return permissionsAnswer()
    if (method === 'GET' && path === '/api/prescriptions') {
      listQueries.push(search)
      return listAnswer()
    }
    if (method === 'GET') return new Response(JSON.stringify({ data: [] }))
    changes.push({ method, path, body: body && JSON.parse(String(body)) })
    return changeAnswer()
  }))
})
afterEach(() => { vi.useRealTimers() })

const wrapper = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{children}</SWRConfig>
)

const row = (number: string) => screen.getByText(number).closest('tr') as HTMLElement
const choose = (name: string) => fireEvent.click(screen.getByRole('menuitem', { name }))
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
/** The shared table may say it in English or with the key of its text */
const pressNextPage = () => fireEvent.click(screen.getByRole('button', { name: /next ?page/i }))

async function openMenu(number: string) {
  render(<PrescriptionsPage />, { wrapper })
  await screen.findByText(number)
  fireEvent.keyDown(within(row(number)).getByRole('button', { name: 'actions.menu' }), { key: 'Enter' })
  return (await screen.findAllByRole('menuitem')).map((item) => item.textContent)
}

describe('the list of prescriptions', () => {
  it('shows the day that was saved and never "null" as a name', async () => {
    render(<PrescriptionsPage />, { wrapper })
    await screen.findByText('2026-00001')

    expect(within(row('2026-00001')).getByText('Ana')).toBeTruthy()
    expect(row('2026-00001').textContent).toContain('1 dic 2026')
    expect(within(row('2026-00002')).getByText('notAvailable')).toBeTruthy()
  })

  it('says that it is expired from the day after its last one, and can still be corrected or cancelled', async () => {
    listAnswer = () => new Response(JSON.stringify({ data: [{ ...active, valid_until: '2025-02-08' }] }))
    expect(await openMenu('2026-00001')).toEqual(['actions.view', 'edit', 'actions.download_pdf', 'actions.cancel'])
    expect(within(row('2026-00001')).getByText('status.expired')).toBeTruthy()

    choose('actions.view')
    expect(within(await screen.findByRole('dialog')).getByText('prescriptions.status.expired')).toBeTruthy()
  })

  it('still reads one that was saved as dispensed, and does not offer to look for them', async () => {
    listAnswer = () => new Response(JSON.stringify({ data: [{ ...active, status: 'dispensed' }] }))
    render(<PrescriptionsPage />, { wrapper })
    expect(await screen.findByText('status.dispensed')).toBeTruthy()

    fireEvent.keyDown(screen.getByRole('combobox', { name: 'filters.status' }), { key: 'Enter' })
    expect((await screen.findAllByRole('option')).map((option) => option.textContent))
      .toEqual(['filters.all', 'status.active', 'status.expired', 'status.cancelled'])
  })

  it('comes back as it was left', async () => {
    window.history.replaceState(null, '', '/prescriptions?status=cancelled&search=00002')
    render(<PrescriptionsPage />, { wrapper })

    expect(await screen.findByText('2026-00002')).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('2026-00001')).toBeNull())
    expect(screen.getByDisplayValue('00002')).toBeTruthy()
    expect(listQueries[listQueries.length - 1]).toContain('status=cancelled')
  })

  it('leaves alone the date while its year is being typed, and remembers it', async () => {
    render(<PrescriptionsPage />, { wrapper })
    await screen.findByText('2026-00001')
    const from = screen.getByLabelText('filters.dateFrom') as HTMLInputElement

    for (const typed of ['0002-12-01', '0020-12-01', '0202-12-01', '2026-12-01']) {
      fireEvent.change(from, { target: { value: typed } })
      expect(from.value).toBe(typed)
    }
    expect(window.location.search).toBe('?from=2026-12-01')
    await waitFor(() => expect(listQueries[listQueries.length - 1]).toContain('startDate=2026-12-01'))
    expect(listQueries.join()).not.toContain('0002-12-01')
  })

  it('shows the start of the next page, not its end', async () => {
    const many = Array.from({ length: 60 }, (_, index) => ({ ...active, id: `rx-${index}`, prescription_number: `2026-${index}` }))
    listAnswer = () => new Response(JSON.stringify({ data: many }))
    render(<PrescriptionsPage />, { wrapper })
    await screen.findByText('2026-0')
    fireEvent.click(row('2026-0'))
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()

    pressNextPage()
    expect(screen.getByText('2026-55')).toBeTruthy()
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
  })

  it('finds by medication without accents', async () => {
    listAnswer = () => new Response(JSON.stringify({
      data: [active, { ...active, id: 'rx-3', prescription_number: '2026-00003', items: [{ ...active.items[0], medication_name: 'Ácido fólico' }] }],
    }))
    render(<PrescriptionsPage />, { wrapper })
    await screen.findByText('2026-00001')

    fireEvent.change(screen.getByPlaceholderText('search_placeholder'), { target: { value: 'acido' } })
    await waitFor(() => expect(screen.queryByText('2026-00001')).toBeNull())
    expect(screen.getByText('2026-00003')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('search_placeholder'), { target: { value: 'nada' } })
    expect(await screen.findByText('no_matches.title')).toBeTruthy()
  })

  it('says that the list could not be read instead of that there are none, and tries again', async () => {
    listAnswer = () => new Response('{}', { status: 500 })
    render(<PrescriptionsPage />, { wrapper })
    expect((await screen.findByRole('alert')).textContent).toContain('load_failed.title')

    listAnswer = () => new Response(JSON.stringify({ data: [] }))
    press('actions.retry')
    expect(await screen.findByText('empty.title')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('still has what was searched after a filter that could not be read', async () => {
    render(<PrescriptionsPage />, { wrapper })
    await screen.findByText('2026-00001')
    fireEvent.change(screen.getByPlaceholderText('search_placeholder'), { target: { value: '00002' } })
    await waitFor(() => expect(screen.queryByText('2026-00001')).toBeNull())

    const answer = listAnswer
    listAnswer = () => new Response('{}', { status: 500 })
    fireEvent.change(screen.getByLabelText('filters.dateFrom'), { target: { value: '2026-12-01' } })
    await screen.findByRole('alert')

    listAnswer = answer
    press('actions.retry')
    expect(await screen.findByText('2026-00002')).toBeTruthy()
    expect(screen.getByDisplayValue('00002')).toBeTruthy()
    expect(screen.queryByText('2026-00001')).toBeNull()
  })
})

it('keeps the keyboard in the filters after clearing them, because the button to clear goes away', async () => {
  render(<PrescriptionsPage />, { wrapper })
  await screen.findByText('2026-00001')
  fireEvent.change(screen.getByLabelText('filters.dateFrom'), { target: { value: '2026-12-01' } })
  const clear = await screen.findByRole('button', { name: 'filters.reset' })
  clear.focus()
  fireEvent.click(clear)

  await waitFor(() => expect(screen.queryByRole('button', { name: 'filters.reset' })).toBeNull())
  expect(document.activeElement).toBe(screen.getByLabelText('filters.status'))
})

describe('more prescriptions than fit in a page', () => {
  /** The most recent one comes first */
  const many = Array.from({ length: 60 }, (_, index) => (
    { ...active, id: `rx-${index}`, prescription_number: `2026-${String(60 - index).padStart(5, '0')}` }
  ))
  const goToSecondPage = async () => {
    listAnswer = () => new Response(JSON.stringify({ data: many }))
    render(<PrescriptionsPage />, { wrapper })
    await screen.findByText('2026-00060')
    pressNextPage()
    expect(screen.queryByText('2026-00060')).toBeNull()
  }
  const search = () => fireEvent.change(screen.getByPlaceholderText('search_placeholder'), { target: { value: 'ana' } })
  const filter = () => fireEvent.change(screen.getByLabelText('filters.dateFrom'), { target: { value: '2026-12-01' } })

  it.each([['search', search], ['filter', filter]])('shows the most recent ones after a %s from the second page', async (_name, change) => {
    await goToSecondPage()
    change()

    expect(await screen.findByText('2026-00060')).toBeTruthy()
    expect(screen.getByText('1 / 2')).toBeTruthy()
  })

  it('keeps the order that was chosen after a search', async () => {
    await goToSecondPage()
    fireEvent.click(screen.getByText('fields.number'))
    pressNextPage()
    search()

    expect(await screen.findByText('2026-00001')).toBeTruthy()
    expect(screen.queryByText('2026-00060')).toBeNull()
  })
})

describe('what each person can do', () => {
  const EVERYTHING = ['actions.view', 'edit', 'actions.download_pdf', 'actions.cancel']

  it('offers only what they have permission for', async () => {
    permissionsAnswer = () => new Response(JSON.stringify({
      workspaceRole: 'viewer', clinicRole: 'assistant', permissions: { 'prescriptions.view': true, 'prescriptions.edit': false },
    }))
    render(<PrescriptionsPage />, { wrapper })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'actions.new' })).toBeNull())

    fireEvent.keyDown(within(row('2026-00001')).getByRole('button', { name: 'actions.menu' }), { key: 'Enter' })
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['actions.view'])
    choose('actions.view')
    expect((await screen.findByRole('dialog')).textContent).toContain('Avisar si hay fiebre')
    expect(screen.queryByRole('button', { name: 'common.edit' })).toBeNull()
  })

  it.each([
    ['are still loading', () => new Promise<Response>(() => {})],
    ['could not be read', () => new Response('{}', { status: 500 })],
  ])('hides nothing when the permissions %s', async (_reason, answer) => {
    permissionsAnswer = answer
    expect(await openMenu('2026-00001')).toEqual(EVERYTHING)
    expect(screen.getByRole('button', { name: 'actions.new', hidden: true })).toBeTruthy()
  })
})

describe('the menu of a prescription', () => {
  it('corrects it, sending only what changed', async () => {
    await openMenu('2026-00001')
    choose('edit')
    const diagnosis = within(await screen.findByRole('dialog')).getByRole('textbox', { name: 'fields.diagnosis' })
    fireEvent.change(diagnosis, { target: { value: 'Gingivitis' } })
    press('common.save')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(changes).toEqual([{
      method: 'PUT', path: '/api/prescriptions/rx-1', body: { clinic_id: 'clinic-1', diagnosis: 'Gingivitis', seen: [{ patient_id: 'p1', diagnosis: 'Pulpitis' }] },
    }])
    expect(toast.success).toHaveBeenCalledTimes(1)
  })

  it('only lets read and download a cancelled one', async () => {
    expect(await openMenu('2026-00002')).toEqual(['actions.view', 'actions.download_pdf'])
    choose('actions.view')
    expect(within(await screen.findByRole('dialog')).queryByRole('button', { name: 'common.edit' })).toBeNull()
  })

  it('shows everything that was written, in its order, and goes on to correct it', async () => {
    await openMenu('2026-00001')
    choose('actions.view')
    const text = (await screen.findByRole('dialog')).textContent ?? ''
    expect(text).toContain('1 dic 2026')
    expect(text).toContain('Avisar si hay fiebre')
    expect(text).toContain('No cambiar por otra marca')
    expect(text).toMatch(/1\. Amoxicilina.*: 21.*2\. Ibuprofeno/)

    press('common.edit')
    expect(await screen.findByText('prescriptions.modal.edit_title')).toBeTruthy()
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
  })

  it('shows the dose that somebody else corrects while it is open, and goes on from that one', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await openMenu('2026-00001')
    choose('actions.view')
    expect((await screen.findByRole('dialog')).textContent).toContain('1 cápsula')

    const items = active.items.map((item) => ({ ...item, dosage: '2 cápsulas' }))
    listAnswer = () => new Response(JSON.stringify({ data: [{ ...active, items }, cancelled] }))
    // The person comes back to the app a minute later
    act(() => { vi.advanceTimersByTime(60_000) })
    fireEvent.focus(window)
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('2 cápsulas'))

    press('common.edit')
    expect(await screen.findAllByDisplayValue('2 cápsulas')).toHaveLength(2)
  })

  it('takes the keyboard into each window and back to the menu when it closes', async () => {
    await openMenu('2026-00001')
    const menu = within(row('2026-00001')).getByRole('button', { hidden: true, name: 'actions.menu' })
    choose('actions.view')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('dialog')))

    press('common.edit')
    await screen.findByText('prescriptions.modal.edit_title')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('dialog')))

    const diagnosis = screen.getByRole('textbox', { name: 'fields.diagnosis' })
    diagnosis.focus()
    fireEvent.change(diagnosis, { target: { value: 'Gingivitis' } })
    press('common.cancel')
    await waitFor(() => expect(document.activeElement?.textContent).toContain('keepEditing'))
    press('keepEditing')
    expect(document.activeElement).toBe(diagnosis)

    press('common.cancel')
    press('confirm')
    expect(document.activeElement).toBe(menu)
  })

  it('cancels it once, and keeps asking when it could not be cancelled', async () => {
    changeAnswer = () => new Response('{}', { status: 403 })
    await openMenu('2026-00001')
    choose('actions.cancel')
    await screen.findByText('confirm.cancel_description')
    const confirm = screen.getByRole('button', { name: 'actions.cancel' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('permissions.denied.description'))
    expect(changes).toEqual([{ method: 'DELETE', path: '/api/prescriptions/rx-1', body: undefined }])
    expect(screen.getByText('confirm.cancel_description')).toBeTruthy()

    changeAnswer = () => new Response('{}')
    await waitFor(() => expect((screen.getByRole('button', { name: 'actions.cancel' }) as HTMLButtonElement).disabled).toBe(false))
    // The shared question may not listen for a moment, so that a double touch counts as one
    await new Promise((resolve) => setTimeout(resolve, 350))
    press('actions.cancel')
    await waitFor(() => expect(screen.queryByText('confirm.cancel_description')).toBeNull())
    expect(changes).toHaveLength(2)
  })
})
