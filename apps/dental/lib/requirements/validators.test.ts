import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GuardContext } from './index'

const ctx: GuardContext = { clinicId: 'clinic-1' }
const ANSWERS: Record<string, unknown> = {
  '/api/settings/time': { data: { work_days: 22, hours_per_day: 8, real_pct: 80 } },
  '/api/fixed-costs': { data: [{ amount_cents: 1850000 }, { amount_cents: 325050 }] },
  '/api/assets/summary': { data: { monthly_depreciation_cents: 0, asset_count: 0 } },
  '/api/supplies': { data: [{ id: 'supply-1' }] },
  '/api/services': [{ id: 'service-1' }],
}
const requested: string[] = []
let answers: Record<string, unknown>

const forbidden = Symbol('forbidden')

beforeEach(() => {
  answers = { ...ANSWERS }
  requested.length = 0
  vi.resetModules()
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = url.split('?')[0]
    requested.push(path)
    const answer = answers[path]
    if (answer instanceof Error) throw answer
    return answer === forbidden
      ? new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 })
      : new Response(JSON.stringify(answer), { status: 200 })
  }))
})
afterEach(() => vi.unstubAllGlobals())

const missing = async (reqs: any[]) => (await (await import('./index')).evaluateRequirements(ctx, reqs)).missing

async function canRegisterTreatment() {
  const { useRequirementsGuard } = await import('./useGuard')
  const { result } = renderHook(() => useRequirementsGuard(() => ctx))
  return act(() => result.current.ensureReady('create_treatment'))
}

describe('requirements to register a treatment', () => {
  it('asks for what is really missing', async () => {
    answers['/api/fixed-costs'] = { data: [] }
    answers['/api/assets/summary'] = { data: { monthly_depreciation_cents: 0, asset_count: 1 } }
    expect(await missing(['cost_per_min'])).toEqual(['fixed_costs', 'cost_per_min'])
  })

  it('is complete when the time and the costs give a cost per minute', async () => {
    const { hasCostPerMinute } = await import('./validators')
    expect(await hasCostPerMinute(ctx)).toBe(true)
    answers['/api/settings/time'] = { data: null }
    vi.resetModules()
    expect(await (await import('./validators')).hasCostPerMinute(ctx)).toBe(false)
  })

  it('does not stop who has no permission to see the costs, because the API checks them', async () => {
    for (const path of ['/api/settings/time', '/api/fixed-costs', '/api/assets/summary']) answers[path] = forbidden
    expect(await canRegisterTreatment()).toEqual({ allowed: true, missing: [] })
  })

  it('does not take a lost connection for an empty clinic', async () => {
    answers['/api/assets/summary'] = new TypeError('Failed to fetch')
    expect(await canRegisterTreatment()).toEqual({ allowed: true, missing: [] })
  })

  it('stops a treatment when something is really missing', async () => {
    answers['/api/assets/summary'] = { data: { monthly_depreciation_cents: 50000, asset_count: 1 } }
    answers['/api/services'] = []
    expect(await canRegisterTreatment()).toEqual({ allowed: false, missing: ['service_recipe'] })
  })

  it('does not show a step of the setup as done when it could not be checked', async () => {
    answers['/api/fixed-costs'] = new TypeError('Failed to fetch')
    expect(await missing(['fixed_costs'])).toContain('fixed_costs')
  })

  it('asks each route once', async () => {
    await missing(['service_recipe', 'cost_per_min'])
    expect([...requested].sort()).toEqual(Array.from(new Set(requested)).sort())
  })

  it('does not ask for the first asset of a clinic that said it owns no equipment', async () => {
    answers['/api/assets/summary'] = { data: { monthly_depreciation_cents: 0, asset_count: 0, no_own_equipment: false } }
    expect(await missing(['depreciation'])).toEqual(['depreciation'])
    answers['/api/assets/summary'] = { data: { monthly_depreciation_cents: 0, asset_count: 0, no_own_equipment: true } }
    expect(await canRegisterTreatment()).toEqual({ allowed: true, missing: [] })
  })

  it('does without supplies as soon as there is a service, because a consultation uses none', async () => {
    answers['/api/supplies'] = { data: [] }
    answers['/api/services'] = []
    expect(await missing(['supplies', 'service_recipe'])).toEqual(['supplies', 'service_recipe'])
    answers['/api/services'] = [{ id: 'service-1' }]
    expect(await missing(['supplies', 'service_recipe'])).toEqual([])
  })

  it('does not say that the supplies are missing while one of the two could not be read', async () => {
    const { hasAnySupply } = await import('./validators')
    answers['/api/supplies'] = { data: [] }
    answers['/api/services'] = forbidden
    expect(await hasAnySupply(ctx)).toBeNull()
    answers['/api/supplies'] = forbidden
    answers['/api/services'] = []
    expect(await hasAnySupply(ctx)).toBeNull()
  })

  it('looks again at what was missing, because it may have just been added', async () => {
    answers['/api/services'] = []
    answers['/api/supplies'] = { data: [] }
    expect(await missing(['supplies'])).toEqual(['supplies'])
    answers['/api/supplies'] = { data: [{ id: 'supply-1' }] }
    expect(await missing(['supplies'])).toEqual([])
    await missing(['supplies'])
    expect(requested.filter((path) => path === '/api/supplies')).toHaveLength(2)
  })
})
