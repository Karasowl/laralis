export interface ServiceAmount {
  name: string
  value: number
}

export interface ServiceSlice extends ServiceAmount {
  /** From 0 to 100. Not `percent`: the chart library has its own, from 0 to 1, and a field with that name replaces it. */
  share: number
  /** How many services this slice groups. Only "others" has more than one. */
  services: number
  isOthers: boolean
}

const MAX_SLICES = 8

/**
 * Biggest service first. With more services than colors, the small ones share a
 * single slice, because a repeated color makes two services look like the same.
 */
export function buildServiceSlices(data: ServiceAmount[], maxSlices = MAX_SLICES): ServiceSlice[] {
  const sold = data.filter((item) => item.value > 0).sort((a, b) => b.value - a.value)
  const total = sold.reduce((sum, item) => sum + item.value, 0)
  const toSlice = (item: ServiceAmount, services = 1): ServiceSlice => ({
    name: item.name,
    value: item.value,
    share: (item.value / total) * 100,
    services,
    isOthers: services > 1,
  })

  if (sold.length <= maxSlices) return sold.map((item) => toSlice(item))

  const rest = sold.slice(maxSlices - 1)
  const restValue = rest.reduce((sum, item) => sum + item.value, 0)
  return [
    ...sold.slice(0, maxSlices - 1).map((item) => toSlice(item)),
    toSlice({ name: '', value: restValue }, rest.length),
  ]
}
