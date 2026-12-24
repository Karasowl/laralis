import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useInitialLoading } from './use-initial-loading'

describe('useInitialLoading', () => {
  it('waits for a hook that starts without loading', () => {
    const { result, rerender } = renderHook(({ loading }) => useInitialLoading(loading), {
      initialProps: { loading: false },
    })
    expect(result.current).toBe(true)
    rerender({ loading: true })
    expect(result.current).toBe(true)
    rerender({ loading: false })
    expect(result.current).toBe(false)
  })

  it('stays loaded while the numbers refresh', () => {
    const { result, rerender } = renderHook(({ loading }) => useInitialLoading(loading), {
      initialProps: { loading: true },
    })
    rerender({ loading: false })
    rerender({ loading: true })
    expect(result.current).toBe(false)
  })
})
