import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WorkspacesClinicsSettingsClient from './WorkspacesClinicsSettingsClient'

const session = vi.hoisted(() => ({ userId: '', canEdit: true }))

vi.mock('next-intl', () => {
  const t = (key: string, values?: { name?: string }) => (values?.name ? `${key} ${values.name}` : key)
  return { useTranslations: () => t }
})
vi.mock('@/contexts/workspace-context', () => ({
  useWorkspace: () => ({
    user: { id: session.userId },
    workspace: { id: 'workspace-1', name: 'Dental Ana' },
    currentClinic: { id: 'clinic-1', name: 'Centro' },
  }),
}))
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => ({ can: () => session.canEdit }) }))
vi.mock('@/components/layouts/use-open-clinic', () => ({
  useOpenClinic: () => ({ openClinic: vi.fn(), opening: null, windows: null }),
}))

const ANSWERS: Record<string, unknown> = {
  '/api/workspaces?list=true': [{ id: 'workspace-1', name: 'Dental Ana', slug: 'dental-ana', owner_id: 'ana' }],
  '/api/workspaces/workspace-1/clinics': {
    data: [
      { id: 'clinic-1', name: 'Centro' },
      { id: 'clinic-2', name: 'Norte' },
    ],
  },
}

const buttons = async (userId: string, canEdit = true) => {
  Object.assign(session, { userId, canEdit })
  render(<WorkspacesClinicsSettingsClient />)
  await screen.findByText('Norte')
  return screen.getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent)
}

beforeEach(() => {
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(ANSWERS[url])))
})

describe('who can delete a clinic from its screen', () => {
  it('the owner of the workspace', async () => {
    expect(await buttons('ana')).toEqual(
      expect.arrayContaining(['deleteNamed Dental Ana', 'deleteNamed Centro', 'deleteNamed Norte', 'editNamed Norte'])
    )
  })

  it('nobody else, also when they can change its details', async () => {
    const seen = await buttons('administrator')
    expect(seen).toContain('editNamed Norte')
    expect(seen.join()).not.toContain('deleteNamed')
  })

  it('whoever only looks has neither', async () => {
    expect((await buttons('viewer', false)).join()).not.toMatch(/deleteNamed|editNamed/)
  })
})
