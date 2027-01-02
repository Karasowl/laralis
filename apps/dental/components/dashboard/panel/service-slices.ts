import { familyKey, normalizeFamilyName } from '@/lib/calc/service-family'
import type { ServiceROI } from '@/app/api/analytics/service-roi/route'

/** What the services card can compare. */
export type ServiceMetric = 'collected' | 'profit' | 'count'

export interface ServiceAmount {
  name: string
  family_name?: string | null
  /** Cents, or treatments when they are counted. */
  value: number
}

export interface ServiceSlice extends ServiceAmount {
  /** Follows the service when new numbers change the order. */
  id: string
  /** From 0 to 100. Not `percent`: the chart library has its own, from 0 to 1, and a field with that name replaces it. */
  share: number
  /** How many services this slice groups. Only "others" has more than one. */
  services: number
  isOthers: boolean
  /** Position in the palette. */
  color: number
}

const MAX_SLICES = 8
const MAX_LOSSES = 5

/** Profit or treatments of each service, the same numbers as in the profitability tab. */
export function amountsOf(results: ServiceROI[], metric: 'profit' | 'count'): ServiceAmount[] {
  return results.map((service) => ({
    name: service.service_name,
    family_name: service.family_name,
    value: metric === 'profit' ? service.total_profit_cents : service.total_sales,
  }))
}

// Add the signed amounts before the pie separates losses or puts small slices together.
export function familyAmounts(data: ServiceAmount[]): ServiceAmount[] {
  const grouped = new Map<string, ServiceAmount>()
  data.forEach((item, index) => {
    const key = familyKey(item.family_name)
    if (!key) {
      grouped.set(String(index), item)
      return
    }
    const entry = grouped.get(key) ?? { name: normalizeFamilyName(item.family_name)!, value: 0 }
    entry.value += item.value
    grouped.set(key, entry)
  })
  return Array.from(grouped.values())
}

const byAmount = (data: ServiceAmount[]) => data.filter((item) => item.value > 0).sort((a, b) => b.value - a.value)

/**
 * Biggest service first. With more services than colors, the small ones share a
 * single slice, because a repeated color makes two services look like the same.
 * `colorsOf` says which amounts give the colors, so each service keeps its own
 * when the card compares something else.
 */
export function buildServiceSlices(
  data: ServiceAmount[],
  colorsOf: ServiceAmount[] = data,
  maxSlices = MAX_SLICES
): ServiceSlice[] {
  const sold = byAmount(data)
  const total = sold.reduce((sum, item) => sum + item.value, 0)
  const alone = sold.length <= maxSlices ? sold : sold.slice(0, maxSlices - 1)
  const rest = sold.slice(alone.length)

  const colorNames = byAmount(colorsOf).slice(0, rest.length > 0 ? maxSlices - 1 : maxSlices).map((item) => item.name)
  const known = alone.map((item, index) => (
    alone.findIndex((other) => other.name === item.name) === index ? colorNames.indexOf(item.name) : -1
  ))
  const free = Array.from({ length: maxSlices }, (_, color) => color).filter((color) => !known.includes(color))

  // Two services may share a name
  const repeated = (name: string, index: number) => alone.slice(0, index).filter((item) => item.name === name).length

  const slices = alone.map((item, index) => ({
    ...item,
    id: `${item.name}|${repeated(item.name, index)}`,
    share: (item.value / total) * 100,
    services: 1,
    isOthers: false,
    color: known[index] >= 0 ? known[index] : free.shift() ?? 0,
  }))
  if (rest.length === 0) return slices

  const value = rest.reduce((sum, item) => sum + item.value, 0)
  return [
    ...slices,
    {
      id: 'others',
      name: '',
      value,
      share: (value / total) * 100,
      services: rest.length,
      isOthers: true,
      color: maxSlices - 1,
    },
  ]
}

/** Services that left nothing, the biggest loss first. A slice cannot be negative, so they are written apart. */
export function buildLosses(data: ServiceAmount[], maxLosses = MAX_LOSSES): Array<ServiceAmount & { services: number }> {
  const losses = data
    .filter((item) => item.value <= 0)
    .sort((a, b) => a.value - b.value)
    .map((item) => ({ ...item, services: 1 }))
  if (losses.length <= maxLosses) return losses

  const rest = losses.slice(maxLosses - 1)
  return [
    ...losses.slice(0, maxLosses - 1),
    { name: '', value: rest.reduce((sum, item) => sum + item.value, 0), services: rest.length },
  ]
}
