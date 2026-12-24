import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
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
  state.missing = ['supplies', 'service_recipe']
  render(<SetupPage />)
  await waitFor(() => expect(step('supplies').getAttribute('aria-current')).toBe('step'))
  expect(step('depreciation').closest('.hidden')).toBeNull()
  fireEvent.click(step('depreciation'))
  expect(step('depreciation').getAttribute('aria-current')).toBe('step')
  expect((step('service_recipe') as HTMLButtonElement).disabled).toBe(true)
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
