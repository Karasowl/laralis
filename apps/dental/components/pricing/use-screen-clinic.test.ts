import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useScreenClinic } from './use-screen-clinic'

const inHeader = vi.fn()
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: inHeader() }) }))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: 'of-another-tab' } }) }))

it('works with the clinic of the header, and with the one of the cookie while the header loads', () => {
  const { result, rerender } = renderHook(() => useScreenClinic()?.id)
  expect(result.current).toBe('of-another-tab')

  inHeader.mockReturnValue({ id: 'in-header' })
  rerender()
  expect(result.current).toBe('in-header')
})
