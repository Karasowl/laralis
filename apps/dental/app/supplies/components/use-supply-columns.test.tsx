import { cleanup, render, renderHook, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { Supply } from '@/lib/types'
import { supplyRow } from './supply-row'
import { useSupplyColumns } from './use-supply-columns'

it.each(['wide', 'phone'] as const)('says of which supply is the menu of each row: %s', (screenSize) => {
  const gloves = supplyRow({ id: 'gloves', name: 'Guantes de nitrilo', price_cents: 18990 } as Supply, 'Insumo')
  const { result } = renderHook(() => useSupplyColumns({ onEdit: vi.fn() }))
  const menu = result.current[screenSize].find(({ key }) => key === 'actions')!
  render(<>{menu.render!(undefined, gloves, 0)}</>)
  screen.getByRole('button', { name: 'common.actions: Guantes de nitrilo' })
})

it.each(['wide', 'phone'] as const)('asks for the portions instead of showing a cost of zero, and warns when few are left: %s', (screenSize) => {
  const gloves = {
    id: 'gloves', name: 'Guantes', price_cents: 19000, portions: 25, cost_per_portion_cents: 760, stock_quantity: 40, min_stock_alert: 5,
  } as Supply
  const { result } = renderHook(() => useSupplyColumns({}))
  const shown = (change: Partial<Supply>) => {
    cleanup()
    const row = supplyRow({ ...gloves, ...change }, 'Insumo')
    return render(<>{result.current[screenSize].map(({ key, render: cell }) => <p key={key}>{cell?.(undefined, row, 0)}</p>)}</>).container.textContent
  }
  expect(shown({})).toBe(shown({ stock_counted: true }))
  expect(shown({})).toContain('$7.60')
  expect(shown({})).not.toMatch(/fewLeft|outOfStock|portionsMissing/)
  expect(shown({ stock_quantity: 5 })).toContain('supplies.inventory.fewLeft')
  expect(shown({ stock_quantity: 0, stock_counted: true })).toContain('supplies.inventory.outOfStock')
  const incomplete = shown({ portions: 0, cost_per_portion_cents: 0 })
  expect(incomplete).toContain('supplies.portionsMissing')
  expect(incomplete).not.toContain('$0.00')
})
