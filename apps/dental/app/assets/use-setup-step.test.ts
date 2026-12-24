import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSetupStep } from './use-setup-step'

const state = vi.hoisted(() => ({ push: vi.fn(), workspace: undefined as { onboarding_completed?: boolean } | undefined }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: state.push }) }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ workspace: state.workspace }) }))

const step = () => renderHook(() => useSetupStep())

beforeEach(() => {
  state.push.mockReset()
  state.workspace = undefined
  sessionStorage.clear()
})

describe('going back to the guide of the initial setup', () => {
  it.each([
    ['the clinic is not ready', { onboarding_completed: false }, null, true],
    ['the clinic is ready, although the guide opened the screen', { onboarding_completed: true }, '1', false],
    ['that is not known and the guide opened the screen', undefined, '1', true],
    ['that is not known and the person came by the menu', undefined, null, false],
  ])('when %s', (_when, workspace, mark, goesBack) => {
    state.workspace = workspace
    if (mark) sessionStorage.setItem('return_to_setup', mark)
    expect(step().result.current()).toBe(goesBack)
    expect(state.push.mock.calls).toEqual(goesBack ? [['/setup']] : [])
    expect(sessionStorage.getItem('return_to_setup')).toBeNull()
  })

  it('does not take away the screen where the person already went while it was saved', () => {
    state.workspace = { onboarding_completed: false }
    const { result, unmount } = step()
    unmount()
    expect(result.current()).toBe(false)
    expect(state.push).not.toHaveBeenCalled()
  })
})
