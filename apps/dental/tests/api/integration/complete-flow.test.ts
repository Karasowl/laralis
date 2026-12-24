// @vitest-environment node
/**
 * The way of the money through the whole app: a supply, the service that uses it, the treatment of a
 * patient and what the clinic needs to earn. The routes, the formulas and the storage are the real ones.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { ANA, CENTRO, LUIS, NORTE, SUR, app, call, type Row } from '@/tests/helpers/in-memory-app'
import { POST as createPatient } from '@/app/api/patients/route'
import { POST as createService } from '@/app/api/services/route'
import { PUT as updateService } from '@/app/api/services/[id]/route'
import { GET as getServiceCost } from '@/app/api/services/[id]/cost/route'
import { POST as addSupplyToService } from '@/app/api/services/[id]/supplies/route'
import { GET as listSupplies, POST as createSupply } from '@/app/api/supplies/route'
import { PUT as updateSupply } from '@/app/api/supplies/[id]/route'
import { GET as listTreatments, POST as createTreatment } from '@/app/api/treatments/route'
import { EquilibriumCalculator } from '@/lib/calc/equilibrium'
import { calculateBreakEvenPoint, calculateRequiredServices } from '@/lib/calc/puntoEquilibrio'
import { calcularPrecioFinal, calculateDiscountAmount, calculateFixedCost } from '@/lib/calc/tarifa'
import { costPerPortion, variableCostForService } from '@/lib/calc/variable'

type Route = Parameters<typeof call>[0]

const GLOVES = { name: 'Test Gloves', category: 'insumo', presentation: 'box', price_cents: 5000, portions: 100 }

/** Saves through a route and gives back what it answers. */
async function save(route: Route, path: string, body: Row, { method = 'POST', id }: { method?: string; id?: string } = {}) {
  const response = await call(route, path, { method, body, id })
  expect(response.status, JSON.stringify(response.body)).toBeLessThan(300)
  return response.body.data as Row
}

/** A cleaning of 30 minutes that uses two gloves. */
async function saveCleaning() {
  const supply = await save(createSupply, '/api/supplies', GLOVES)
  const service = await save(createService, '/api/services', { name: 'Test Cleaning', est_minutes: 30, margin_pct: 50 })
  const line = await save(addSupplyToService, `/api/services/${service.id}/supplies`, { supply_id: supply.id, qty: 2 }, { id: service.id })
  return { supply, service, line }
}

const costOf = async (id: string) => (await call(getServiceCost, `/api/services/${id}/cost`, { id })).body.data as Row

/** The cleaning done to a new patient. */
async function saveTreatment(serviceId: string) {
  const patient = await save(createPatient, '/api/patients', { first_name: 'Test', last_name: 'Patient', email: 'test@patient.com' })
  const treatment = await save(createTreatment, '/api/treatments', {
    patient_id: patient.id, service_id: serviceId, treatment_date: '2026-11-16', minutes: 30, margin_pct: 50,
    price_cents: 20000, status: 'completed',
    // The browser may hold old costs. The ones of the clinic are the ones that count
    fixed_per_minute_cents: 1, variable_cost_cents: 1,
  })
  return { patient, treatment }
}

const treatmentsOf = async (patientId: string) =>
  (await call(listTreatments, `/api/treatments?patient_id=${patientId}`)).body.data as Row[]

beforeEach(async () => {
  // 20 days of 8 hours at 80% are 7,680 minutes, and 38,400.00 a month among them are 5.00 each
  app.reset({
    settings_time: [{ id: 'time', clinic_id: CENTRO, work_days: 20, hours_per_day: 8, real_pct: 80 }],
    fixed_costs: [{ id: 'rent', clinic_id: CENTRO, amount_cents: 3_840_000 }],
  })
  await app.signIn(ANA, CENTRO)
})

describe('API Integration - Complete Business Flow', () => {
  describe('Supply to Service Flow', () => {
    it('should create supply and use in service calculation', async () => {
      const { supply, service, line } = await saveCleaning()
      expect(supply.cost_per_portion_cents).toBe(50)
      expect(line).toMatchObject({ service_id: service.id, supply_id: supply.id, qty: 2 })

      const cost = await costOf(service.id)
      expect(cost).toMatchObject({ fixed_cost_cents: 15000, variable_cost_cents: 100, total_cost_cents: 15100 })

      // With a margin of 50% the price covers the cost and half of it more
      const target_price = calcularPrecioFinal(cost.total_cost_cents, service.margin_pct) / 100
      await save(updateService, `/api/services/${service.id}`, { target_price }, { method: 'PUT', id: service.id })
      expect(app.row('services', service.id)).toMatchObject({ clinic_id: CENTRO, price_cents: 22650, margin_pct: 50 })
    })

    it('should update costs when supply price changes', async () => {
      const { supply, service } = await saveCleaning()
      const updated = await save(updateSupply, `/api/supplies/${supply.id}`, { price_cents: 7500 }, { method: 'PUT', id: supply.id })
      expect(updated.cost_per_portion_cents).toBe(75)
      expect(await costOf(service.id)).toMatchObject({ variable_cost_cents: 150, total_cost_cents: 15150 })
    })
  })

  describe('Patient to Treatment Flow', () => {
    it('should create patient and record treatment', async () => {
      const { service } = await saveCleaning()
      const { patient, treatment } = await saveTreatment(service.id)
      expect(app.row('patients', patient.id)).toMatchObject({ clinic_id: CENTRO, first_name: 'Test', first_visit_date: '2026-11-16' })

      expect(app.row('treatments', treatment.id)).toMatchObject({
        clinic_id: CENTRO, patient_id: patient.id, service_id: service.id, status: 'completed', price_cents: 20000,
        fixed_cost_per_minute_cents: 500, duration_minutes: 30, variable_cost_cents: 100, margin_pct: 50,
        snapshot_costs: { fixedPerMinuteCents: 500, variableCostCents: 100, marginPct: 50, total_cost_cents: 15100, priceCents: 20000 },
      })
    })

    it('should maintain treatment history when service changes', async () => {
      const { supply, service } = await saveCleaning()
      const { patient } = await saveTreatment(service.id)
      const before = await treatmentsOf(patient.id)
      expect(before).toHaveLength(1)

      await save(updateService, `/api/services/${service.id}`, { margin_pct: 75, target_price: 900, est_minutes: 60 }, { method: 'PUT', id: service.id })
      await save(updateSupply, `/api/supplies/${supply.id}`, { price_cents: 90000 }, { method: 'PUT', id: supply.id })
      expect(await costOf(service.id)).toMatchObject({ price_cents: 90000, total_cost_cents: 31800 })

      expect(await treatmentsOf(patient.id)).toEqual(before)
    })
  })

  describe('Multi-Tenancy Isolation', () => {
    it('should isolate data between clinics', async () => {
      await app.signIn(LUIS, SUR)
      const other = await save(createSupply, '/api/supplies', { ...GLOVES, name: 'Other Clinic Supply' })
      expect(other.clinic_id).toBe(SUR)

      await app.signIn(ANA, CENTRO)
      const own = await save(createSupply, '/api/supplies', GLOVES)
      const { body } = await call(listSupplies, '/api/supplies')
      expect(body.data.map(({ id, clinic_id }: Row) => [id, clinic_id])).toEqual([[own.id, CENTRO]])

      // Nor can a service of hers use it
      const service = await save(createService, '/api/services', { name: 'Test Cleaning', est_minutes: 30 })
      const line = await call(addSupplyToService, `/api/services/${service.id}/supplies`, {
        method: 'POST', body: { supply_id: other.id, qty: 1 }, id: service.id,
      })
      expect(line.status).toBe(400)
      expect(app.rows('service_supplies')).toEqual([])
    })

    it('should prevent cross-clinic service updates', async () => {
      const { service } = await saveCleaning()
      const stored = app.row('services', service.id)
      const change = (body: Row) => call(updateService, `/api/services/${service.id}`, { method: 'PUT', body, id: service.id })

      // To the clinic of Luis, to the other one of hers, and Luis himself from his
      expect((await change({ clinic_id: SUR, margin_pct: 75 })).status).toBe(403)
      expect((await change({ clinic_id: NORTE, margin_pct: 75 })).status).toBe(404)
      await app.signIn(LUIS, SUR)
      expect((await change({ margin_pct: 75 })).status).toBe(404)

      expect(app.row('services', service.id)).toEqual(stored)
      expect(stored?.clinic_id).toBe(CENTRO)
    })
  })

  describe('Calculation Consistency', () => {
    it('should calculate break-even point correctly', () => {
      const fixedCostsCents = 5_000_000
      const priceCents = 25_000
      const workDays = 20

      // Without materials each service leaves its whole price
      expect(calculateRequiredServices(fixedCostsCents, priceCents)).toBe(200)

      // With materials of 35 of each 100. The screen and Lara use one function each, and they agree
      const screen = EquilibriumCalculator.calculate(fixedCostsCents, 35, workDays, 0)
      const lara = calculateBreakEvenPoint({ monthlyFixedCostsCents: fixedCostsCents, averageVariablePercentage: 0.35 })
      expect(screen).toMatchObject({ breakEvenRevenueCents: 7_692_308, dailyTargetCents: 384_615 })
      expect(lara.breakEvenRevenueCents).toBe(screen.breakEvenRevenueCents)

      // The number of services is enough, and one less is not
      const services = calculateRequiredServices(screen.breakEvenRevenueCents, priceCents)
      expect(services * priceCents).toBeGreaterThanOrEqual(screen.breakEvenRevenueCents)
      expect((services - 1) * priceCents).toBeLessThan(screen.breakEvenRevenueCents)
    })

    it('should maintain calculation precision with cents', () => {
      const thirds = { price_cents: 10000, portions: 3 }
      expect({
        portion: costPerPortion(thirds),
        threePortions: variableCostForService([{ qty: 3, supply: thirds }]),
        minutes: calculateFixedCost(3, 33333),
        discount: calculateDiscountAmount(12345, 'percentage', 15),
        price: calcularPrecioFinal(33333, 33),
      }).toEqual({
        portion: 3333,
        // The cents that one portion loses do not add up
        threePortions: 10000,
        minutes: 99999,
        discount: 1852,
        price: 44333,
      })
    })
  })
})
