// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { getEffectivePattern, type WorkingDaysConfig } from '@/lib/calc/dates'

const CLINIC = '11111111-1111-4111-8111-111111111111'
let rows: Array<Record<string, unknown>> = []
let signedIn = true
let canEdit = true
let granted: string[] | null = null
const insert = vi.fn(async (_table: string, _id: string, row: Record<string, unknown>) => { rows.push({ ...row }) })
const patch = vi.fn(async (_table: string, _id: string, row: Record<string, unknown>) => { Object.assign(rows[0], row) })

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => `t:${key}` }))
vi.mock('@/lib/supabase', () => ({ isSupabaseConfigured: () => true }))
vi.mock('@/lib/clinic', () => ({
  resolveClinicContext: async () =>
    signedIn ? { clinicId: CLINIC, userId: 'u' } : { error: { status: 401, message: 'Unauthorized' } },
}))
vi.mock('@/lib/permissions', () => ({
  forbiddenIfMissingPermission: async (_user: string, _clinic: string, permission: string) =>
    (granted ? granted.includes(permission) : canEdit) ? null : Response.json({ error: 'Forbidden' }, { status: 403 }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/data-backend', () => ({
  shouldReturnConvexData: () => true,
  shouldUseConvexOnlyWritePath: () => true,
  shouldWriteConvexData: () => true,
}))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: async () => rows,
  upsertConvexDocumentByLegacyId: (...args: Parameters<typeof insert>) => insert(...args),
  patchConvexDocumentByLegacyId: (...args: Parameters<typeof patch>) => patch(...args),
}))

import { GET, POST } from './route'

const DAYS = {
  manual: { monday: true, tuesday: true, wednesday: false, thursday: true, friday: true, saturday: false, sunday: false },
  detected: null,
  useHistorical: false,
}
const STORED = {
  id: 's1',
  clinic_id: CLINIC,
  work_days: 22,
  working_days_per_month: 22,
  hours_per_day: 8,
  real_pct: 0.8,
  real_hours_percentage: 0.8,
  monthly_goal_cents: 5000000,
  working_days_config: DAYS,
  updated_at: '2026-12-01T00:00:00.000Z',
}

const url = 'http://localhost/api/settings/time'
const read = async () => (await (await GET(new NextRequest(url))).json()).data
const save = async (body: object) => {
  const response = await POST(new NextRequest(url, { method: 'POST', body: JSON.stringify(body) }))
  return { status: response.status, json: await response.json() }
}
const stored = () => rows[0]

beforeEach(() => {
  insert.mockClear()
  patch.mockClear()
  rows = [{ ...STORED }]
  signedIn = true
  canEdit = true
  granted = null
})

describe('time settings route', () => {
  it('says in the language of the person that the session ended', async () => {
    signedIn = false
    expect(await save({ work_days: 20 })).toMatchObject({ status: 401, json: { error: 't:sessionError' } })
    expect(patch).not.toHaveBeenCalled()
  })

  it('says in the language of the person that the role cannot change the time', async () => {
    canEdit = false
    expect(await save({ work_days: 20 })).toMatchObject({ status: 403, json: { error: 't:description' } })
    expect(patch).not.toHaveBeenCalled()
  })

  it('gives only the goal and the working days to who sees the break-even point but not the settings', async () => {
    const goal = `${url}?only=goal`
    granted = ['break_even.view']
    const response = await GET(new NextRequest(goal))
    expect((await response.json()).data).toEqual({ work_days: 22, working_days_config: DAYS, monthly_goal_cents: 5000000 })
    expect((await GET(new NextRequest(url))).status).toBe(403)

    granted = ['settings.view']
    expect((await GET(new NextRequest(goal))).status).toBe(403)
    expect((await GET(new NextRequest(url))).status).toBe(200)

    granted = null
    rows = []
    expect(await (await GET(new NextRequest(goal))).json()).toEqual({ data: null })
  })

  it('returns the working days the clinic chose', async () => {
    expect((await read()).working_days_config).toEqual(DAYS)
  })

  it('does not count the week that a migration put in every old row', async () => {
    const { working_days_per_month: _days, ...old } = STORED
    const week = { manual: { ...DAYS.manual, wednesday: true, saturday: true }, detected: null, useHistorical: true }
    rows = [{ ...old, working_days_config: week }]
    expect(await read()).toMatchObject({ work_days: 22, working_days_config: null })

    // The service wizard sends the time without the week, and the row looks new from then on
    await save({ work_days: 22, hours_per_day: 8, real_pct: 80 })
    expect((await read()).working_days_config).toBeNull()

    await save({ working_days_config: week })
    expect((await read()).working_days_config).toEqual(week)
  })

  it('keeps the days per month of an old row when the person only chooses its week', async () => {
    const { working_days_per_month: _days, ...old } = STORED
    const week = { manual: { ...DAYS.manual, wednesday: true, saturday: true }, detected: null, useHistorical: true }
    rows = [{ ...old, working_days_config: week }]
    await save({ working_days_config: week })
    expect(await read()).toMatchObject({ work_days: 22, working_days_config: week })
  })

  it('returns the percentage without floating point noise', async () => {
    rows = [{ ...STORED, real_pct: 0.57, real_hours_percentage: 0.57 }]
    expect((await read()).real_pct).toBe(57)
    rows = [{ ...STORED, real_pct: 0.725, real_hours_percentage: 0.725 }]
    expect((await read()).real_pct).toBe(72.5)
  })

  it('keeps the goal and the working days when the client does not send them', async () => {
    const { status, json } = await save({ work_days: 20, hours_per_day: 8, real_pct: 80 })
    expect(status).toBe(200)
    expect(stored()).toMatchObject({ work_days: 20, monthly_goal_cents: 5000000, working_days_config: DAYS })
    expect(json.data).toMatchObject({ work_days: 20, monthly_goal_cents: 5000000, working_days_config: DAYS })
  })

  it('changes only the goal when only the goal is sent', async () => {
    const { status } = await save({ monthly_goal_cents: 7500000 })
    expect(status).toBe(200)
    expect(stored()).toMatchObject({
      work_days: 22,
      hours_per_day: 8,
      real_pct: 0.8,
      monthly_goal_cents: 7500000,
      working_days_config: DAYS,
    })
  })

  it('clears the goal when it is sent empty', async () => {
    await save({ monthly_goal_cents: null })
    expect(stored().monthly_goal_cents).toBeNull()
  })

  it('stores new working days', async () => {
    const next = { ...DAYS, manual: { ...DAYS.manual, saturday: true } }
    await save({ working_days_config: next })
    expect(stored().working_days_config).toEqual(next)
  })

  it('never stores a week without working days', async () => {
    const off = Object.fromEntries(Object.keys(DAYS.manual).map((day) => [day, false]))
    await save({ working_days_config: { ...DAYS, manual: off } })
    expect(stored().working_days_config).toBeNull()

    const rarely = Object.fromEntries(Object.keys(DAYS.manual).map((day) => [day, 0.2]))
    const detected = { pattern: rarely, confidence: 70, sampleSize: 30, lastUpdated: '2026-12-01' }
    await save({ working_days_config: { manual: DAYS.manual, detected, useHistorical: true } })
    expect(getEffectivePattern(stored().working_days_config as WorkingDaysConfig)).toEqual(DAYS.manual)
  })

  it('rejects values that would leave the cost per minute wrong', async () => {
    for (const body of [
      { real_pct: 0 },
      { real_pct: -5 },
      { real_pct: 101 },
      { real_pct: 'abc' },
      { real_pct: [80] },
      { work_days: true },
      { monthly_goal_cents: 'abc' },
      { monthly_goal_cents: {} },
      { monthly_goal_cents: true },
      { work_days: 0 },
      { work_days: 32 },
      { hours_per_day: 25 },
      { working_days_config: { manual: {} } },
    ]) {
      const { status, json } = await save(body)
      expect(status, JSON.stringify(body)).toBe(400)
      expect(json.error).toMatch(/^t:time\.validation\./)
      expect(json.message).toBe(json.error)
    }
    expect(patch).not.toHaveBeenCalled()
  })

  it('lets the clinic save again when the stored week is incomplete', async () => {
    rows = [{ ...STORED, working_days_config: { useHistorical: true } }]
    expect((await read()).working_days_config).toBeNull()
    expect((await save({ work_days: 20 })).status).toBe(200)
    expect(stored().working_days_config).toEqual({ useHistorical: true })
  })

  it('asks for the missing data when the clinic has nothing stored', async () => {
    rows = []
    expect((await save({ monthly_goal_cents: 100 })).status).toBe(400)
    expect(insert).not.toHaveBeenCalled()
    expect((await save({ work_days: 22, hours_per_day: 8, real_pct: 80 })).status).toBe(200)
    expect(stored()).toMatchObject({ clinic_id: CLINIC, work_days: 22, real_pct: 0.8, monthly_goal_cents: null, working_days_config: null })
  })
})

describe('profit goal', () => {
  it('cannot overwrite an existing profit goal with invalid collections', async () => {
    await save({ monthly_profit_goal_cents: 100_000 })
    for (const value of ['1e309', 1e20, -1, 0.4, false]) {
      expect((await save({ monthly_goal_cents: value })).status).toBe(400)
    }
    expect(stored()).toMatchObject({ monthly_profit_goal_cents: 100_000, monthly_goal_cents: null })
  })

  const plan = 1_500_000
  it('keeps the plan when the schedule changes and allows switching back to collections', async () => {
    expect((await save({ monthly_profit_goal_cents: plan })).status).toBe(200)
    expect(stored()).toMatchObject({ monthly_profit_goal_cents: plan, monthly_goal_cents: null, working_days_config: DAYS })
    const goal = await GET(new NextRequest(`${url}?only=goal`))
    expect((await goal.json()).data).toEqual({
      monthly_profit_goal_cents: plan, monthly_goal_cents: null, work_days: 22, working_days_config: DAYS,
    })
    await save({ work_days: 19, monthly_goal_cents: null })
    expect((await read()).monthly_profit_goal_cents).toEqual(plan)
    expect((await save({ monthly_goal_cents: 7_000_000 })).status).toBe(200)
    expect(stored()).toMatchObject({ monthly_profit_goal_cents: null, monthly_goal_cents: 7_000_000, work_days: 19 })
    await save({ monthly_profit_goal_cents: plan })
    await save({ monthly_profit_goal_cents: null })
    expect((await read()).monthly_profit_goal_cents).toBeNull()
  })

  it('rejects conflicting and malformed goals without writing a partial change', async () => {
    for (const body of [
      { monthly_profit_goal_cents: plan, monthly_goal_cents: 5_000 },
      ...[{}, 1.1, -1, true, '5', 1e20].map(monthly_profit_goal_cents => ({ monthly_profit_goal_cents })),
    ]) expect((await save(body)).status).toBe(400)
    expect(patch).not.toHaveBeenCalled()
    expect(stored()).toEqual(STORED)
  })
})
