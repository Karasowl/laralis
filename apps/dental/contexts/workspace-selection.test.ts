import { describe, expect, it } from 'vitest'
import { chooseClinic, chooseWorkspace, isHiddenWorkspace, type Clinic, type Workspace } from './workspace-selection'
import { setupDestination } from './use-workspace-redirects'

const workspace = (id: string, over: Partial<Workspace> = {}): Workspace => ({
  id,
  name: id,
  slug: id,
  status: 'active',
  onboarding_completed: true,
  onboarding_step: 3,
  ...over,
})
const draft = (id: string) => workspace(id, { status: 'draft', onboarding_completed: false })
const clinic = (id: string): Clinic => ({ id, workspace_id: 'w', name: id, is_active: true })

describe('chooseWorkspace', () => {
  const list = [workspace('one'), workspace('two')]

  it('takes the first wanted one that the person can still open', () => {
    expect(chooseWorkspace(list, ['gone', undefined, 'two', 'one'], false)?.id).toBe('two')
    expect(chooseWorkspace(list, ['gone'], false)?.id).toBe('one')
    expect(chooseWorkspace([], ['one'], false)).toBeNull()
  })

  it('leaves an unfinished one for the setup, unless there is no other', () => {
    const mixed = [draft('half'), workspace('done')]
    expect(chooseWorkspace(mixed, ['half'], false)?.id).toBe('done')
    expect(chooseWorkspace(mixed, ['half'], true)?.id).toBe('half')
    expect(chooseWorkspace([draft('half')], [], false)?.id).toBe('half')
  })

  it('knows the old rows that have no status', () => {
    const old = [
      workspace('half', { status: undefined, onboarding_completed: false }),
      workspace('done', { status: undefined }),
    ]
    expect(chooseWorkspace(old, [], false)?.id).toBe('done')
    expect(isHiddenWorkspace(workspace('gone', { status: 'deleted' }))).toBe(true)
  })
})

describe('chooseClinic', () => {
  it('takes the first wanted one, and otherwise the first of the workspace', () => {
    const list = [clinic('north'), clinic('south')]
    expect(chooseClinic(list, [undefined, 'other', 'south'])?.id).toBe('south')
    expect(chooseClinic(list, ['other'])?.id).toBe('north')
    expect(chooseClinic([], ['north'])).toBeNull()
  })
})

describe('setupDestination', () => {
  it('leaves alone who has a finished workspace', () => {
    expect(setupDestination('/', workspace('done'))).toBeNull()
    expect(setupDestination('/patients', workspace('done'))).toBeNull()
  })

  it('sends who has no workspace to create one', () => {
    expect(setupDestination('/', null)).toBe('/onboarding')
    expect(setupDestination('/setup', null)).toBe('/onboarding')
    expect(setupDestination('/onboarding', null)).toBeNull()
  })

  it('lets who is setting up fill in every step, also after reloading the page', () => {
    for (const path of ['/setup', '/setup/resume', '/assets', '/fixed-costs', '/time', '/supplies', '/services']) {
      expect(setupDestination(path, draft('half')), path).toBeNull()
    }
    expect(setupDestination('/', draft('half'))).toBe('/setup/resume')
    expect(setupDestination('/patients', draft('half'))).toBe('/setup/resume')
  })

  it('does not take anyone away from a page that is not part of the app', () => {
    for (const path of ['/invite/abc', '/book/clinica', '/terms', '/privacy', '/auth/login', '/setup/cancel']) {
      expect(setupDestination(path, null), path).toBeNull()
    }
  })
})
