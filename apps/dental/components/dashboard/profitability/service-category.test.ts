import { describe, expect, it } from 'vitest'
import type { ServiceROI } from '@/app/api/analytics/service-roi/route'
import { categoryOf } from './service-category'

const service = (category: ServiceROI['category'], profitCents: number) =>
  ({ category, avg_profit_per_sale_cents: profitCents }) as ServiceROI

describe('categoryOf', () => {
  it('keeps the group of a service that earns money', () => {
    expect(categoryOf(service('star', 50_000))).toBe('star')
    expect(categoryOf(service('volume', 1))).toBe('volume')
  })

  it('never says to keep a service that loses money', () => {
    expect(categoryOf(service('star', -60_000))).toBe('review')
    expect(categoryOf(service('gem', 0))).toBe('review')
  })

  it('does not judge a service with few sales, not even when it lost money', () => {
    expect(categoryOf(service('few_sales', 500_000))).toBe('few_sales')
    expect(categoryOf(service('few_sales', -60_000))).toBe('few_sales')
  })
})
