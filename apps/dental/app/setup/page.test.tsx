import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import SetupPage from './page'

const IDS = ['depreciation', 'fixed_costs', 'cost_per_min', 'supplies', 'service_recipe']
const state = vi.hoisted(() => ({ missing: [] as string[], unknown: [] as string[], clinicId: 'north' }))
const replace = vi.hoisted(() => vi.fn())
const refreshWorkspaces = vi.hoisted(() => vi.fn(async () => {}))

vi.mock('next/navigation', () => {
  const router = { push: vi.fn(), replace }
  return { useRouter: () => router }
})
vi.mock('next-intl', () => {
  const translators = new Map<string, unknown>()
  const translator = (group = '') => (key: string, values?: Record<string, unknown>) =>
    [group && `${group}.`, key, values && ` ${Object.values(values).join('/')}`].filter(Boolean).join('')
  return {
    useTranslations: (group = '') => {
      if (!translators.has(group)) translators.set(group, translator(group))
      return translators.get(group)
    },
  }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn() } }))
vi.mock('@/components/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/contexts/workspace-context', () => ({
  useWorkspace: () => ({
    workspace: { id: 'w', onboarding_completed: false }, currentClinic: { id: state.clinicId }, loading: false,
    refreshWorkspaces, setWorkspace: vi.fn(),
  }),
}))
// What could not be checked also counts as missing
vi.mock('@/lib/requirements', () => ({
  evaluateRequirements: async () => ({ missing: [...state.missing, ...state.unknown], unknown: [...state.unknown] }),
}))

const COUNT = /^setupWizard\.progress\.count/
const count = () => screen.queryByText(COUNT)?.textContent
const check = () => fireEvent.click(screen.getByRole('button', { name: 'setupWizard.progress.refresh' }))
const step = (id: string) => screen.getByRole('button', { name: new RegExp(`setupWizard\\.steps\\.${id}\\.title`) })
const isOpen = (id: string) => step(id).getAttribute('aria-current') === 'step'
const answer = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

beforeEach(() => {
  Object.assign(state, { missing: [], unknown: [], clinicId: 'north' })
  vi.clearAllMocks()
  answer(200, {})
})

it('does not say that nothing is done when it could not read the data', async () => {
  state.unknown = IDS
  render(<SetupPage />)
  expect(await screen.findByRole('heading', { name: 'setupWizard.toasts.checkError' })).not.toBeNull()
  expect(count()).toBeUndefined()
  expect(screen.queryByText(/progress\.percent/)).toBeNull()
})

it('keeps what it knew of the steps that could not be checked again', async () => {
  render(<SetupPage />)
  await screen.findByText('setupWizard.progress.count 5/5')
  expect(toast.error).not.toHaveBeenCalled()

  Object.assign(state, { unknown: IDS })
  check()
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('setupWizard.toasts.checkError'))
  expect(count()).toBe('setupWizard.progress.count 5/5')

  Object.assign(state, { missing: ['supplies'], unknown: ['depreciation'] })
  check()
  await waitFor(() => expect(count()).toBe('setupWizard.progress.count 4/5'))
})

it('does not give the steps of one clinic to another', async () => {
  const { rerender } = render(<SetupPage />)
  await screen.findByText('setupWizard.progress.count 5/5')
  Object.assign(state, { unknown: IDS, clinicId: 'south' })
  rerender(<SetupPage />)
  await screen.findByRole('heading', { name: 'setupWizard.toasts.checkError' })
})

it('does not ask to finish a step that could not be checked', async () => {
  state.unknown = IDS
  render(<SetupPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'setupWizard.navigation.nextShort' }))
  await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2))
  expect(toast.info).not.toHaveBeenCalled()
})

it('lets go back to a finished step, and shows all of them on a phone', async () => {
  state.missing = ['cost_per_min', 'supplies', 'service_recipe']
  render(<SetupPage />)
  await waitFor(() => expect(isOpen('cost_per_min')).toBe(true))
  expect(step('depreciation').closest('.hidden')).toBeNull()
  fireEvent.click(step('depreciation'))
  expect(isOpen('depreciation')).toBe(true)
  for (const id of ['supplies', 'service_recipe']) expect((step(id) as HTMLButtonElement).disabled).toBe(true)
})

describe('a clinic whose services use no material', () => {
  beforeEach(async () => {
    state.missing = ['supplies', 'service_recipe']
    render(<SetupPage />)
    await waitFor(() => expect(isOpen('supplies')).toBe(true))
    screen.getByText('setupWizard.withoutSupplies')
  })

  it('goes on to its first service without adding supplies', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'setupWizard.navigation.nextShort' }))
    expect(isOpen('service_recipe')).toBe(true)
    expect(toast.info).not.toHaveBeenCalled()

    // It is not taken back to the supplies each time it asks how it is going
    check()
    await waitFor(() => expect(screen.getByRole('button', { name: 'setupWizard.progress.refresh' })).toHaveProperty('disabled', false))
    expect(isOpen('service_recipe')).toBe(true)
    expect(screen.queryByText('setupWizard.withoutSupplies')).toBeNull()
  })

  it('opens the services from their own card too', () => {
    fireEvent.click(step('service_recipe'))
    expect(isOpen('service_recipe')).toBe(true)
  })
})

describe('a clinic that owns no equipment', () => {
  const answerButton = () => screen.findByRole('button', { name: 'setupWizard.withoutEquipment.action' })

  it('goes on to the fixed costs without adding an asset', async () => {
    state.missing = [...IDS]
    render(<SetupPage />)
    const button = await answerButton()
    state.missing = IDS.slice(1)
    fireEvent.click(button)
    await waitFor(() => expect(isOpen('fixed_costs')).toBe(true))
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1)!
    expect([url, init?.method]).toEqual(['/api/setup/equipment?clinicId=north', 'POST'])
    expect(screen.queryByRole('button', { name: 'setupWizard.withoutEquipment.action' })).toBeNull()
  })

  it('stays in the step, and knows why, when the answer could not be saved', async () => {
    state.missing = [...IDS]
    render(<SetupPage />)
    const button = await answerButton()
    answer(403, { error: 'Forbidden', message: 'You do not have permission: assets.create' })
    fireEvent.click(button)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('connection.forbidden'))
    expect(isOpen('depreciation')).toBe(true)
    expect(((await answerButton()) as HTMLButtonElement).disabled).toBe(false)
  })

  it('is not asked when the clinic already has assets, nor while nobody can tell', async () => {
    state.unknown = ['depreciation']
    render(<SetupPage />)
    await waitFor(() => expect(isOpen('depreciation')).toBe(true))
    expect(screen.queryByRole('button', { name: 'setupWizard.withoutEquipment.action' })).toBeNull()
    state.unknown = []
    check()
    await screen.findByText('setupWizard.progress.count 5/5')
    fireEvent.click(step('depreciation'))
    expect(screen.queryByRole('button', { name: 'setupWizard.withoutEquipment.action' })).toBeNull()
  })
})

it.each([
  [404, { error: 'Workspace not found' }, 'setupWizard.toasts.finishError'],
  [403, { error: 'Forbidden', message: 'Missing permission' }, 'connection.forbidden'],
  [500, { error: 'Internal server error' }, 'connection.server'],
])('explains in the language of the person that it could not finish: %s', async (status, body, message) => {
  render(<SetupPage />)
  const finish = await screen.findByRole('button', { name: 'setupWizard.navigation.completeReady' })
  answer(status, body)
  fireEvent.click(finish)
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message))
  expect(replace).not.toHaveBeenCalled()
})

it('opens the panel when it finishes', async () => {
  render(<SetupPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'setupWizard.navigation.completeReady' }))
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/'))
  const [url, init] = vi.mocked(fetch).mock.calls.at(-1)!
  expect([url, init?.method, init?.body]).toEqual(['/api/workspaces/w', 'PUT', '{"onboarding_completed":true}'])
})
