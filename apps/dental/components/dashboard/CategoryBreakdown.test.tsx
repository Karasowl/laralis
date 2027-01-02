import { cloneElement, type ReactElement } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CategoryBreakdown } from './CategoryBreakdown'

vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

const props = { metric: 'collected', drawn: 'collected', onMetricChange: () => undefined } as const

describe('CategoryBreakdown', () => {
  it('writes on each slice its share of the total', async () => {
    render(<CategoryBreakdown {...props} data={[{ name: 'Endodoncia', value: 90_000 }, { name: 'Resina', value: 30_000 }]} />)

    // The labels appear when the slices finish opening
    expect(await screen.findByText('75%', {}, { timeout: 5_000 })).toBeTruthy()
    expect(screen.getByText('25%')).toBeTruthy()
  })

  it('separates the slices with a line, which a single service does not need', async () => {
    const lines = () => Array.from(document.querySelectorAll('.recharts-pie-sector path'), (path) => path.getAttribute('stroke'))
    const { unmount } = render(<CategoryBreakdown {...props} data={[{ name: 'Endodoncia', value: 9 }, { name: 'Resina', value: 3 }]} />)
    await waitFor(() => expect(lines()).toEqual(['#fff', '#fff']))
    unmount()

    render(<CategoryBreakdown {...props} data={[{ name: 'Endodoncia', value: 9 }, { name: 'Resina', value: 0 }]} />)
    await waitFor(() => expect(lines()).toEqual(['none']))
  })

  it('writes the services without profit apart, because a slice cannot be negative', () => {
    render(
      <CategoryBreakdown
        {...props}
        metric="profit"
        drawn="profit"
        data={[{ name: 'Endodoncia', value: 90_000 }, { name: 'Limpieza', value: -12_500 }]}
      />
    )

    expect(screen.getByRole('button', { name: 'Endodoncia' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Limpieza' })).toBeNull()
    expect(screen.getByText('withoutProfit')).toBeTruthy()
    expect(screen.getByText('-$125.00')).toBeTruthy()
  })

  it('switches between the family and the services that collected the money', () => {
    render(<CategoryBreakdown {...props} data={[
      { name: 'Original', value: 20_000, family_name: 'Resina' },
      { name: 'Nivel 1', value: 30_000, family_name: 'resina' },
    ]} />)
    const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    tap('byFamily')
    expect(screen.queryByRole('button', { name: 'Original' })).toBeNull()
    tap('Resina')
    expect(screen.getByText('$500.00')).toBeTruthy()
    tap('byService')
    expect(screen.getByRole('button', { name: 'Original' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Nivel 1' })).toBeTruthy()
  })

  it('writes treatments and not money when it counts them', () => {
    render(<CategoryBreakdown {...props} metric="count" drawn="count" data={[{ name: 'Resina', value: 12 }]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Resina' }))

    expect(screen.getByText('treatmentCount')).toBeTruthy()
    expect(screen.queryByText('$0.12')).toBeNull()
  })
})
