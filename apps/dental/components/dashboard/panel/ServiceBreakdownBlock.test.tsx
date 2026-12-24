import { cloneElement, useState, type ReactElement } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ServiceBreakdownBlock } from './ServiceBreakdownBlock'
import type { ServiceMetric } from './service-slices'

vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 400, height: 220 }),
}))

const range = { from: '2026-05-01', to: '2026-05-31' }
const april = { from: '2026-04-01', to: '2026-04-30' }

// The request hook may remember what it answered about a clinic, so each test has its own
let clinic = ''
let test = 0

// The panel keeps the measure and starts the card again with each period
function Panel({ period = range }) {
  const [metric, setMetric] = useState<ServiceMetric>('collected')
  return <ServiceBreakdownBlock key={period.from} clinicId={clinic} range={period} metric={metric} onMetricChange={setMetric} />
}

const service = (service_name: string, total_profit_cents: number, total_sales: number) => ({
  service_id: service_name,
  service_name,
  total_profit_cents,
  total_sales,
})

let results: string | null
let waiting: Promise<void> | null
const asked = () => vi.mocked(fetch).mock.calls.map(([address]) => String(address))
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const names = () => screen.getAllByRole('listitem').map((item) => item.textContent)

beforeEach(() => {
  clinic = `clinic-${test += 1}`
  waiting = null
  results = JSON.stringify({ services: [service('Limpieza', 20_000, 14), service('Endodoncia', 70_000, 3)] })
  vi.stubGlobal('fetch', vi.fn(async (address: string) => {
    if (!address.startsWith('/api/analytics/service-roi')) {
      return new Response(JSON.stringify({ categories: [{ name: 'Resina', value: 90_000 }] }))
    }
    await waiting
    return new Response(results ?? '{}', { status: results ? 200 : 400 })
  }))
})
afterEach(() => { vi.unstubAllGlobals() })

describe('ServiceBreakdownBlock', () => {
  it('asks for the profit and the count of each service only when somebody wants them', async () => {
    render(<Panel />)
    expect(await screen.findByRole('button', { name: 'Resina' })).toBeTruthy()
    expect(asked()).toEqual([
      `/api/dashboard/charts/categories?clinicId=${clinic}&period=custom&date_from=2026-05-01&date_to=2026-05-31`,
    ])

    tap('profit')
    // What is on screen stays, with its own name, until the new numbers arrive
    expect(screen.getByText('descriptions.collected')).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Endodoncia' })).toBeTruthy()
    expect(screen.getByText('descriptions.profit')).toBeTruthy()
    expect(names()).toEqual(['Endodoncia', 'Limpieza'])
    expect(asked()[1]).toBe(`/api/analytics/service-roi?clinicId=${clinic}&startDate=2026-05-01&endDate=2026-05-31`)

    tap('count')
    expect(names()).toEqual(['Limpieza', 'Endodoncia'])
    tap('collected')
    expect(names()).toEqual(['Resina'])
    expect(asked()).toHaveLength(2)
  })

  it('keeps the measure in another period and does not draw there what was collected while it waits', async () => {
    const { rerender } = render(<Panel />)
    await screen.findByRole('button', { name: 'Resina' })
    tap('count')
    await screen.findByRole('button', { name: 'Limpieza' })

    let answer = () => undefined as void
    waiting = new Promise<void>((resolve) => { answer = resolve })
    rerender(<Panel period={april} />)
    await waitFor(() => expect(asked().filter((address) => address.includes('2026-04-01'))).toHaveLength(2))
    // Time for the collected amounts, which do arrive
    await new Promise((resolve) => { setTimeout(resolve, 50) })
    expect(screen.queryByRole('button', { name: 'Resina' })).toBeNull()

    answer()
    expect(await screen.findByRole('button', { name: 'Limpieza' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'count' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('says so when they cannot be read, and what was collected stays at hand', async () => {
    results = null
    render(<Panel />)
    await screen.findByRole('button', { name: 'Resina' })

    tap('count')
    expect(await screen.findByText('loadError')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Resina' })).toBeNull()
    tap('collected')
    await waitFor(() => expect(screen.queryByText('loadError')).toBeNull())
    expect(screen.getByRole('button', { name: 'Resina' })).toBeTruthy()
  })
})
