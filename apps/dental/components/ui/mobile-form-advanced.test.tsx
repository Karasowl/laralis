import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { TouchRadioGroup } from './mobile-form-advanced'

it('says which option is chosen, not only with its colour', () => {
  const options = [{ value: 'campaign', label: 'Campaña' }, { value: 'referral', label: 'Recomendación' }]
  render(<TouchRadioGroup options={options} value="referral" onChange={() => {}} />)

  expect(screen.getByRole('button', { name: 'Recomendación', pressed: true })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Campaña', pressed: false })).toBeTruthy()
})

it('keeps its circle round next to a text of several lines', () => {
  const options = [{ value: 'credit', label: 'Queda a favor', description: 'Se guarda como saldo a favor. Lo puede usar en otro tratamiento.' }]
  render(<TouchRadioGroup options={options} value="" onChange={() => {}} />)

  // Nothing is measured here. Without it the text takes the width of the circle
  expect(screen.getByRole('button').querySelector('.rounded-full')?.classList).toContain('shrink-0')
})
