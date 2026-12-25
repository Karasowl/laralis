import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import ResumeSetupPage from './page'

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }))
vi.mock('next-intl', () => ({
  useLocale: () => 'es',
  useTranslations: (group?: string) => (key: string) => (group ? `${group}.${key}` : key),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
vi.mock('@/components/ui/page-title', () => ({ usePageTitle: () => {} }))
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ logout: vi.fn(), loading: false }) }))
vi.mock('@/contexts/workspace-context', () => {
  const workspaces = [{ id: 'w', name: 'Clínicas del Sur', status: 'draft', onboarding_completed: false }]
  return { useWorkspace: () => ({ workspaces, loading: false, refreshWorkspaces: async () => {} }) }
})

const answer = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
const press = (action: string) => fireEvent.click(screen.getByRole('button', { name: `setupResume.${action}` }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('confirm', () => true)
})

it.each([
  ['continue', 400, { error: 'Completed workspaces do not resume setup' }, 'setupResume.resumeError'],
  ['startOver', 404, { error: 'Workspace not found or unauthorized' }, 'setupResume.archiveError'],
  ['delete', 409, { error: 'Archive it instead', code: 'WORKSPACE_HAS_CRITICAL_DATA' }, 'setupResume.hasCriticalData'],
  ['delete', 500, { error: 'Internal server error' }, 'connection.server'],
  ['continue', 401, { error: 'Unauthorized' }, 'connection.signedOut'],
])('explains in the language of the person why %s failed with %s', async (action, status, body, message) => {
  answer(status, body)
  render(<ResumeSetupPage />)
  press(action)
  await waitFor(() => expect(vi.mocked(toast.error).mock.calls).toEqual([[message]]))
  expect(push).not.toHaveBeenCalled()
})

it('says that there is no connection', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
  render(<ResumeSetupPage />)
  press('continue')
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('connection.offline'))
})

it('opens the guide of the setup that continues', async () => {
  answer(200, { success: true })
  render(<ResumeSetupPage />)
  press('continue')
  await waitFor(() => expect(push).toHaveBeenCalledWith('/setup'))
  const [url, init] = vi.mocked(fetch).mock.calls[0]
  expect([url, init?.method, init?.body]).toEqual(['/api/workspaces/w/lifecycle', 'POST', '{"action":"resume_setup"}'])
})
