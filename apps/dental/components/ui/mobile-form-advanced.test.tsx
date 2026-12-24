import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { TouchRadioGroup } from './mobile-form-advanced'

it('says which option is chosen, not only with its colour', () => {
  const options = [{ value: 'campaign', label: 'Campaña' }, { value: 'referral', label: 'Recomendación' }]
  render(<TouchRadioGroup options={options} value="referral" onChange={() => {}} />)

  expect(screen.getByRole('button', { name: 'Recomendación', pressed: true })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Campaña', pressed: false })).toBeTruthy()
})
