import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Permission } from '@/lib/permissions/types'
import { finishJump, pressSamePage, router, SlowBrowser } from '@/tests/helpers/slow-router'
import { panelAccess } from './use-panel-access'

vi.mock('next/navigation', () => ({ useRouter: () => router }))

const as = (...granted: Permission[]) => panelAccess((permission) => granted.includes(permission))
const OWNER = panelAccess(() => true)
const RECEPTION = as('treatments.view', 'patients.view')
/** Reception that also writes down the expenses. The panel has nothing for them. */
const KEEPS_EXPENSES = as('treatments.view', 'expenses.view')
/** With the campaigns too, the marketing tab of the panel is theirs. */
const SEES_MARKETING = as('treatments.view', 'expenses.view', 'campaigns.view')

type Panel = Parameters<typeof import('./use-panel-entry')['usePanelEntry']>[0]
const panel = (access: Panel['access'], change: Partial<Panel> = {}): Panel =>
  ({ access, loading: false, failed: false, noClinics: false, ...change })

/** The browser opens the page of the app that the address says. Everything else in it is a click. */
async function openBrowser(path: string, type = 'navigate') {
  vi.resetModules()
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue(
    [{ type, name: `https://app.test${path}` }] as unknown as PerformanceEntryList
  )
  const { usePanelEntry } = await import('./use-panel-entry')
  return (first: Panel) =>
    renderHook((now: Panel) => usePanelEntry(now), { initialProps: first, wrapper: SlowBrowser })
}

describe('usePanelEntry', () => {
  beforeEach(() => { router.replace.mockClear() })
  afterEach(() => { vi.unstubAllGlobals() })

  it.each([
    ['nothing of the money', RECEPTION],
    ['only the expenses', KEEPS_EXPENSES],
    ['only the marketing', SEES_MARKETING],
  ])('starts in the treatments when the person can see %s', async (_, access) => {
    const visit = await openBrowser('/')
    const { result } = visit(panel(access))
    expect(router.replace.mock.calls).toEqual([['/treatments']])
    expect(result.current).toBe(false)
  })

  it('starts in the panel for who can see the money', async () => {
    const visit = await openBrowser('/')
    const { result } = visit(panel(OWNER))
    expect(result.current).toBe(true)
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('does not show the panel until it knows who it is, and jumps only once', async () => {
    const visit = await openBrowser('/')
    const { result, rerender } = visit(panel(as(), { loading: true }))
    expect(result.current).toBe(false)
    expect(router.replace).not.toHaveBeenCalled()

    rerender(panel(RECEPTION))
    rerender(panel(as('treatments.view')))
    expect(result.current).toBe(false)
    expect(router.replace).toHaveBeenCalledTimes(1)
  })

  it('jumps again when the person pressed the logo or Back before the treatments arrived', async () => {
    const visit = await openBrowser('/')
    const { result } = visit(panel(KEEPS_EXPENSES))
    await pressSamePage()
    expect(router.replace.mock.calls).toEqual([['/treatments'], ['/treatments']])

    await finishJump()
    expect(result.current).toBe(false)
    expect(router.replace).toHaveBeenCalledTimes(2)
  })

  it('loads the treatments from scratch when every jump comes back to the panel', async () => {
    const load = vi.fn()
    vi.stubGlobal('location', { replace: load })
    const visit = await openBrowser('/')
    visit(panel(RECEPTION))
    for (let jump = 0; jump < 30; jump++) await pressSamePage()

    expect(router.replace).toHaveBeenCalledTimes(10)
    expect(load.mock.calls).toEqual([['/treatments']])
  })

  it('opens the marketing tab to who asks for the panel in the menu', async () => {
    const visit = await openBrowser('/')
    visit(panel(SEES_MARKETING)).unmount()
    router.replace.mockClear()

    const { result } = visit(panel(SEES_MARKETING))
    expect(result.current).toBe(true)
    expect(router.replace).not.toHaveBeenCalled()
  })

  it.each([
    ['came from another screen', '/patients', 'navigate'],
    ['loaded it again', '/', 'reload'],
  ])('keeps the marketing tab for who %s', async (_, path, type) => {
    const visit = await openBrowser(path, type)
    expect(visit(panel(SEES_MARKETING)).result.current).toBe(true)
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('goes to the treatments from the menu too when the panel has nothing for the person', async () => {
    const visit = await openBrowser('/patients')
    expect(visit(panel(KEEPS_EXPENSES)).result.current).toBe(false)
    expect(router.replace).toHaveBeenCalledWith('/treatments')
  })

  it('stays with its notice when the treatments are not theirs either', async () => {
    const visit = await openBrowser('/')
    expect(visit(panel(as('expenses.view'))).result.current).toBe(true)
    expect(router.replace).not.toHaveBeenCalled()
  })

  it.each([
    ['the permissions could not be read', { failed: true }],
    ['there is no clinic yet', { noClinics: true }],
  ])('does not send anybody away when %s', async (_, change) => {
    const visit = await openBrowser('/')
    expect(visit(panel(as('treatments.view'), change)).result.current).toBe(true)
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('keeps the panel in its place while another clinic loads', async () => {
    const visit = await openBrowser('/')
    const { result, rerender } = visit(panel(OWNER))
    rerender(panel(as(), { loading: true }))
    expect(result.current).toBe(true)
    expect(router.replace).not.toHaveBeenCalled()
  })
})
