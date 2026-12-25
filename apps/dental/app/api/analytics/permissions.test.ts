// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const read = vi.fn(async (..._args: unknown[]) => [])
const forbidden = vi.fn(async (..._args: unknown[]) => NextResponse.json({ error: 'Forbidden' }, { status: 403 }))

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }))
vi.mock('next-intl/server', () => ({ getLocale: async () => 'es' }))
vi.mock('@/lib/clinic', () => ({ resolveClinicContext: async () => ({ clinicId: 'a', userId: 'u' }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u' } }, error: null }) } }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@/lib/auth/verify-clinic-access', () => ({ verifyClinicAccess: async () => true }))
vi.mock('@/lib/permissions', () => ({ forbiddenIfMissingPermission: (...args: unknown[]) => forbidden(...args) }))
vi.mock('@/lib/data-backend', () => ({ shouldReturnConvexData: () => true }))
vi.mock('@/lib/convex/server', () => ({
  listConvexDocumentsByClinic: (...args: unknown[]) => read(...args),
  listConvexTable: (...args: unknown[]) => read(...args),
}))

import { GET as acquisitionTrends } from './acquisition-trends/route'
import { GET as compare } from './compare/route'
import { GET as inventoryAlerts } from './inventory/alerts/route'
import { GET as patientStats } from './patients/stats/route'
import { GET as topServices } from './services/top/route'
import { GET as treatmentFrequency } from './treatments/frequency/route'
import { GET as dashboardSupplies } from '../dashboard/supplies/route'

const request = () => new NextRequest('http://localhost/api/analytics?clinic_id=a&clinicId=a&period1_start=2026-01-01&period1_end=2026-01-31&period2_start=2026-02-01&period2_end=2026-02-28')

beforeEach(() => {
  read.mockClear()
  forbidden.mockClear()
})

describe('permissions of the analytics routes', () => {
  it.each([
    ['acquisition-trends', acquisitionTrends, 'patients.view'],
    ['compare', compare, 'financial_reports.view'],
    ['inventory/alerts', inventoryAlerts, 'supplies.view'],
    ['dashboard/supplies', dashboardSupplies, 'supplies.view'],
    ['patients/stats', patientStats, 'patients.view'],
    ['services/top', topServices, 'financial_reports.view'],
    ['treatments/frequency', treatmentFrequency, 'treatments.view'],
  ])('%s reads nothing for a member without the permission', async (_name, GET, permission) => {
    const response = await GET(request())

    expect(response.status).toBe(403)
    expect(forbidden).toHaveBeenCalledWith('u', 'a', permission)
    expect(read).not.toHaveBeenCalled()
  })
})
