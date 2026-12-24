import { render, renderHook, screen } from '@testing-library/react'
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
