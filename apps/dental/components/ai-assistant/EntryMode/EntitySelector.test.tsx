import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { Permission } from '@/lib/permissions'
import { EntitySelector } from './EntitySelector'

const offered = (...permissions: Permission[]) => {
  render(<EntitySelector can={(permission) => permissions.includes(permission)} onSelect={vi.fn()} />)
  return screen.queryAllByRole('button').map((button) => button.dataset.testid?.replace('lara-entry-entity-', ''))
}

it('offers only what each person may save', () => {
  expect(offered('patients.create', 'treatments.create')).toEqual(['patient', 'treatment', 'patientSource'])
})

it('offers a service only to who may set prices, because its price is always asked', () => {
  expect(offered('services.create', 'supplies.create')).toEqual(['supply'])
})

it('offers a service to who may create it with its price', () => {
  expect(offered('services.create', 'services.set_prices')).toEqual(['service'])
})
