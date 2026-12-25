import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AdResults } from '@/lib/calc/ad-verdict'
import { AdVerdictCard } from './AdVerdictCard'

const show = (changes: Partial<AdResults> = {}, isOpen = false) => render(
  <AdVerdictCard
    results={{
      spendCents: 200_000,
      revenueCents: 1_800_000,
      campaignPatients: 16,
      newPatients: 16,
      hasCampaigns: true,
      ...changes,
    }}
    isOpen={isOpen}
  />
)
const number = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent

describe('AdVerdictCard', () => {
  it('answers first and gives the three numbers', () => {
    show()
    expect(screen.getByRole('heading').textContent).toBe('worth_it.title')
    expect([number('spent'), number('patients'), number('back')]).toEqual(['$2,000.00', '16', '$9.00'])
    expect(screen.getByText('not_profit')).toBeTruthy()
    expect(screen.queryByText('uncounted')).toBeNull()
    expect(screen.queryByText('open')).toBeNull()
  })

  it('says who is not counted and that the period is not over', () => {
    show({ newPatients: 20 }, true)
    expect(screen.getByText('uncounted')).toBeTruthy()
    expect(screen.getByText('open')).toBeTruthy()
  })

  it('has no return to give without spending', () => {
    show({ spendCents: 0 })
    expect(screen.getByRole('heading').textContent).toBe('patients_without_spend.title')
    expect(number('back')).toBe('notAvailable')
  })

  it('shows no zeros to a clinic that does not advertise', () => {
    show({ spendCents: 0, revenueCents: 0, campaignPatients: 0, hasCampaigns: false }, true)
    expect(screen.getByRole('heading').textContent).toBe('no_campaigns.title')
    expect(screen.queryByText('spent')).toBeNull()
    expect(screen.queryByText('open')).toBeNull()
  })
})
