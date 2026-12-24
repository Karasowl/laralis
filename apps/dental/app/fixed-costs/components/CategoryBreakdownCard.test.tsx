import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CategoryBreakdownCard } from './CategoryBreakdownCard'

const RENT = { id: 'c1', clinic_id: 'A', category: 'rent', concept: 'Renta', amount_cents: 1850050, created_at: '', updated_at: '' }
const nameOf = () => 'Alquiler'

describe('CategoryBreakdownCard', () => {
  it.each([
    ['there are no costs nor assets', [], 0],
    ['they are still being read', [], null],
    ['every cost is zero', [{ ...RENT, amount_cents: 0 }], 0],
  ])('leaves no empty card when %s', (_when, costs, depreciationCents) => {
    const { container } = render(<CategoryBreakdownCard costs={costs} depreciationCents={depreciationCents} nameOf={nameOf} />)
    expect(container.innerHTML).toBe('')
  })

  it('stays with only the costs or only the assets', () => {
    const { rerender } = render(<CategoryBreakdownCard costs={[RENT]} depreciationCents={null} nameOf={nameOf} />)
    expect(screen.getByText('Alquiler')).not.toBeNull()
    rerender(<CategoryBreakdownCard costs={[]} depreciationCents={210000} nameOf={nameOf} />)
    expect(screen.getByText('fixedCosts.categories.depreciation')).not.toBeNull()
    expect(screen.queryByText('Alquiler')).toBeNull()
  })
})
