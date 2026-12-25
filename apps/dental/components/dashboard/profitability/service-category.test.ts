import { describe, expect, it } from 'vitest'
import type { ServiceROI } from '@/app/api/analytics/service-roi/route'
import { categoryOf } from './service-category'

const service = (category: ServiceROI['category'], profitCents: number, sales = 5) =>
  ({ category, avg_profit_per_sale_cents: profitCents, total_sales: sales }) as ServiceROI

describe('categoryOf', () => {
  it('keeps the group of a service that earns money', () => {
    expect(categoryOf(service('star', 50_000))).toBe('star')
    expect(categoryOf(service('volume', 1))).toBe('volume')
    expect(categoryOf(service('review', 1))).toBe('review')
  })

  it('takes out of its group every service that loses money', () => {
    for (const group of ['star', 'gem', 'volume', 'review'] as const) {
      expect(categoryOf(service(group, -1))).toBe('losing')
    }
    expect(categoryOf(service('gem', 0))).toBe('review')
  })

  it('does not say that a deleted service with few sales loses money, nor that it does not', () => {
    expect(categoryOf(service('review', -60_000, 4))).toBe('few_sales')
  })

  it('does not judge a service with few sales, not even when it lost money', () => {
    expect(categoryOf(service('few_sales', 500_000))).toBe('few_sales')
    expect(categoryOf(service('few_sales', -60_000))).toBe('few_sales')
  })
})
