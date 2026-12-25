import { render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PatientsCapacityTab } from './PatientsCapacityTab'

describe('PatientsCapacityTab', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 4, 20, 12))
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'x' }), { status: 404 })))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('counts until today, so the booked appointments are not patients yet', async () => {
    render(
      <PatientsCapacityTab clinicId="capacity" range={{ from: '2026-05-01', to: '2026-05-31' }} canSeeServices={false} />
    )

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    const asked = vi.mocked(fetch).mock.calls.map(([address]) => String(address))
    expect(asked).toEqual(['/api/reports/summary?clinicId=capacity&from=2026-05-01&to=2026-05-20'])
  })
})
