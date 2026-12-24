import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { lazyPiece } from './LazyPiece'

const Chart = ({ title }: { title: string }) => <p>{title}</p>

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

  it('draws at once what was already downloaded', async () => {
    const Piece = lazyPiece<{ title: string }>(() => Promise.resolve(Chart), <p>loading</p>)
    const first = render(<Piece title="May" />)
    await screen.findByText('May')
    first.unmount()

    render(<Piece title="April" />)
    expect(screen.getByText('April')).toBeTruthy()
  })
})
