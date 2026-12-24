import { cloneElement, type ReactElement } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ServicePie } from './ServicePie'

vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

const pie = (amounts: [string, number][]) => {
  const data = amounts.map(([name, value]) => ({ name, value }))
  return <ServicePie data={data} colorsOf={data} write={String} valueLabel="collected" shareLabel="share" />
}

describe('ServicePie', () => {
  it('keeps the detail of the chosen service when new numbers change the order', () => {
    const { rerender } = render(pie([['Resina', 900], ['Limpieza', 100]]))
    fireEvent.click(screen.getByRole('button', { name: 'Resina' }))
    expect(screen.getByRole('status').textContent).toContain('Resina')

    rerender(pie([['Resina', 900], ['Limpieza', 2100]]))
    expect(screen.getByRole('status').textContent).toContain('Resina')
    expect(screen.getByRole('status').textContent).toContain('30.0%')
    expect(screen.getByRole('button', { name: 'Resina' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('opens the one that was touched when two services share a name', () => {
    render(pie([['Resina', 900], ['Resina', 100]]))
    fireEvent.click(screen.getAllByRole('button', { name: 'Resina' })[1])
    expect(screen.getByRole('status').textContent).toContain('10.0%')
  })
})
