import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ApiResult } from './call-api'
import { DeleteSupply } from './DeleteSupply'
import type { CatalogSupply } from './quick-service'

Element.prototype.scrollIntoView = vi.fn()

const supply = { id: 'guantes', name: 'Guantes' } as CatalogSupply

describe('DeleteSupply', () => {
  it('is not answered by the second tap of a double tap, because it opens under the finger', async () => {
    const onDelete = vi.fn(async () => ({ ok: true, data: null }) as ApiResult<unknown>)
    render(<DeleteSupply supply={supply} onDelete={onDelete} onClose={vi.fn()} />)
    const tap = () => act(async () => void fireEvent.click(screen.getByRole('button', { name: 'common.delete' }), { detail: 1 }))
    await tap()
    expect(onDelete).not.toHaveBeenCalled()

    vi.setSystemTime(Date.now() + 1000)
    await tap()
    expect(onDelete).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('keeps the keyboard on Delete when it could not delete, so Enter tries again', async () => {
    let answer = (_result: ApiResult<unknown>) => {}
    const onDelete = vi.fn(() => new Promise<ApiResult<unknown>>((resolve) => { answer = resolve }))
    render(<DeleteSupply supply={supply} onDelete={onDelete} onClose={vi.fn()} />)
    const button = screen.getByRole('button', { name: 'common.delete' }) as HTMLButtonElement
    button.focus()
    fireEvent.click(button)

    // The browser takes the keyboard away from a button that gets disabled
    expect(button.disabled).toBe(false)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button.textContent).toBe('common.deleting')
    fireEvent.click(button)
    expect(onDelete).toHaveBeenCalledTimes(1)

    await act(async () => answer({ ok: false, status: 503 }))
    expect(screen.getByRole('alert').textContent).not.toContain('delete_supply')
    expect(button.getAttribute('aria-disabled')).toBe('false')
    expect(document.activeElement).toBe(button)
    fireEvent.click(button)
    expect(onDelete).toHaveBeenCalledTimes(2)
  })
})
