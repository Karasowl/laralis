import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lazyPiece } from './LazyPiece'

const Chart = ({ title }: { title: string }) => <p>{title}</p>

afterEach(() => { vi.unstubAllGlobals() })

describe('lazyPiece', () => {
  it('offers to try again when the code could not be downloaded, and then draws it', async () => {
    const download = vi.fn()
      .mockRejectedValueOnce(new Error('Loading chunk 1 failed'))
      .mockResolvedValue(Chart)
    const Piece = lazyPiece<{ title: string }>(download, <p>loading</p>)

    render(<Piece title="Income" />)
    expect(screen.getByText('loading')).toBeTruthy()

    fireEvent.click(await screen.findByRole('button', { name: 'retry' }))
    expect(await screen.findByText('Income')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'retry' })).toBeNull()
  })

  it('reloads the page when the app was updated and that code is no longer there', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { reload })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null)))
    const Piece = lazyPiece(() => Promise.reject(new Error('Loading chunk 1 failed')), <p>loading</p>)

    render(<Piece />)
    const retry = await screen.findByRole('button', { name: 'retry' })
    expect(reload).not.toHaveBeenCalled()

    fireEvent.click(retry)
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
  })

  it('stays on the page while there is no internet', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { reload })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const Piece = lazyPiece(() => Promise.reject(new Error('Loading chunk 1 failed')), <p>loading</p>)

    render(<Piece />)
    fireEvent.click(await screen.findByRole('button', { name: 'retry' }))
    expect(screen.getByText('loading')).toBeTruthy()

    expect(await screen.findByRole('button', { name: 'retry' })).toBeTruthy()
    expect(reload).not.toHaveBeenCalled()
  })

  it('draws at once what was already downloaded', async () => {
    const Piece = lazyPiece<{ title: string }>(() => Promise.resolve(Chart), <p>loading</p>)
    const first = render(<Piece title="May" />)
    await screen.findByText('May')
    first.unmount()

    render(<Piece title="April" />)
    expect(screen.getByText('April')).toBeTruthy()
  })
})
