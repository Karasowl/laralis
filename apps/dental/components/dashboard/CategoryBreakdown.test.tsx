import { cloneElement, type ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CategoryBreakdown } from './CategoryBreakdown'

vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

describe('CategoryBreakdown', () => {
  it('writes on each slice its share of the total', async () => {
    render(<CategoryBreakdown data={[{ name: 'Endodoncia', value: 90_000 }, { name: 'Resina', value: 30_000 }]} />)

    // The labels appear when the slices finish opening
    expect(await screen.findByText('75%', {}, { timeout: 5_000 })).toBeTruthy()
    expect(screen.getByText('25%')).toBeTruthy()
  })
})
