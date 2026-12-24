import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import OnboardingPage from './page'

type Session = { user: { id: string } | null; workspace: { id: string } | null }
const session = vi.hoisted(() => ({ user: null, workspace: null }) as Session)
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('next-intl', () => {
  const t = (key: string) => key
  return { useTranslations: () => t }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }))
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ logout: vi.fn(), loading: false }) }))
vi.mock('@/contexts/workspace-context', () => ({
  useWorkspace: () => ({
    ...session, refreshWorkspaces: async () => {}, setCurrentClinic: vi.fn(),
    setWorkspace: (workspace: { id: string }) => { session.workspace = workspace },
  }),
}))

const nameField = () => document.getElementById('onboarding-workspace-name') as HTMLInputElement | null
const next = () => fireEvent.click(screen.getByTestId('onboarding-next'))
const stored = () => Object.keys(localStorage).filter((key) => key.startsWith('onboarding_progress'))

/** Opens the page the way a browser does: who is signed in is known a moment later. */
function open(id: string) {
  Object.assign(session, { user: null, workspace: null })
  const page = render(<OnboardingPage />)
  session.user = { id }
  page.rerender(<OnboardingPage />)
  return page
}

async function writeName(name: string) {
  next()
  await waitFor(() => expect(nameField()).not.toBeNull())
  fireEvent.change(nameField()!, { target: { value: name } })
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) =>
    Response.json(init?.method === 'POST' ? { workspace: { id: 'w', name: 'Sur' }, clinic: { id: 'c', name: 'Centro' } } : [])))
})

it('keeps what was written when the page is loaded again', async () => {
  open('ana').unmount()
  const first = open('ana')
  await writeName('Clínicas del Sur')
  first.unmount()

  open('ana')
  expect(nameField()?.value).toBe('Clínicas del Sur')
})

it('never shows what another account wrote, and forgets it', async () => {
  const first = open('ana')
  await writeName('Clínicas del Sur')
  first.unmount()
  localStorage.setItem('onboarding_progress:anon', JSON.stringify({ step: 1, data: { workspaceName: 'Sin cuenta' } }))

  open('luis')
  expect(nameField()).toBeNull()
  expect(stored()).toEqual([])
})

it('does not save for another account what is on screen when it signs in from another tab', async () => {
  const page = open('ana')
  await writeName('Clínicas del Sur')
  session.user = { id: 'luis' }
  page.rerender(<OnboardingPage />)
  expect(stored()).toEqual([])
})

it('keeps it when the session ends before finishing', async () => {
  const page = open('ana')
  await writeName('Clínicas del Sur')
  session.user = null
  page.rerender(<OnboardingPage />)
  page.unmount()

  open('ana')
  expect(nameField()?.value).toBe('Clínicas del Sur')
  expect(stored()).toEqual(['onboarding_progress:ana'])
})

it('forgets it once the workspace is created', async () => {
  const page = open('ana')
  await writeName('Clínicas del Sur')
  next()
  await waitFor(() => expect(document.getElementById('onboarding-clinic-name')).not.toBeNull())
  fireEvent.change(document.getElementById('onboarding-clinic-name')!, { target: { value: 'Centro' } })
  expect(stored()).toEqual(['onboarding_progress:ana'])
  next()
  await waitFor(() => expect(router.push).toHaveBeenCalledWith('/setup'))
  page.rerender(<OnboardingPage />)
  expect(stored()).toEqual([])
})
