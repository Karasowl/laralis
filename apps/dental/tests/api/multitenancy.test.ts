// @vitest-environment node
/**
 * A clinic never sees nor changes what belongs to another one. Each test asks the real routes, with a
 * session and with the data of three clinics stored together: two of Ana and one of Luis.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { ANA, CENTRO, EVA, NORTE, SUR, app, call, sessionToken, type Row } from '@/tests/helpers/in-memory-app'
import { GET as listPlatforms } from '@/app/api/marketing/platforms/route'
import { GET as listPatients, POST as createPatient } from '@/app/api/patients/route'
import { DELETE as deletePatient, GET as getPatient, PUT as updatePatient } from '@/app/api/patients/[id]/route'
import { GET as listServices } from '@/app/api/services/route'
import { GET as getWorkspace } from '@/app/api/workspaces/route'
import { CONVEX_SESSION_COOKIE_NAME } from '@/lib/auth/convex-session'

const PATIENT_OF_LUIS = 'patient-sur'
const DENIED = { status: 403, body: { error: 'Clinic access denied' } }

const patient = (id: string, clinic_id: string, first_name: string) => ({
  id, clinic_id, first_name, last_name: 'Prueba', email: `${id}@laralis.test`, created_at: '2026-01-01T00:00:00.000Z',
})
const service = (id: string, clinic_id: string, name: string) => ({ id, clinic_id, name, est_minutes: 30, price_cents: 50000 })
const platform = (id: string, clinic_id: string | null, display_name: string) => ({
  id, clinic_id, display_name, entity_type: 'marketing_platform', is_system: clinic_id === null, is_active: true,
})

const sorted = (rows: Row[], field: string) => rows.map((row) => row[field]).sort()

beforeEach(async () => {
  app.reset({
    patients: [
      patient('patient-1', CENTRO, 'Juan'),
      patient('patient-2', CENTRO, 'María'),
      patient('patient-norte', NORTE, 'Rosa'),
      patient(PATIENT_OF_LUIS, SUR, 'Pedro'),
    ],
    services: [
      service('service-1', CENTRO, 'Limpieza'),
      service('service-norte', NORTE, 'Corona'),
      service('service-sur', SUR, 'Resina'),
    ],
    categories: [
      platform('platform-1', null, 'Meta Ads'),
      platform('platform-2', CENTRO, 'Volantes'),
      platform('platform-norte', NORTE, 'Radio'),
      platform('platform-sur', SUR, 'Perifoneo'),
      { id: 'category-1', clinic_id: CENTRO, entity_type: 'expense', name: 'Renta', display_name: 'Renta' },
    ],
  })
  await app.signIn(ANA, CENTRO)
})

describe('Multi-Tenancy - Aislamiento de Datos', () => {
  describe('Patients API', () => {
    it('debe devolver solo pacientes de la clínica actual', async () => {
      const { status, body } = await call(listPatients, '/api/patients')
      expect(status).toBe(200)
      expect(sorted(body.data, 'first_name')).toEqual(['Juan', 'María'])
      expect(body.data.every((row: Row) => row.clinic_id === CENTRO)).toBe(true)

      // The same person with her other clinic selected sees only that one
      await app.signIn(ANA, NORTE)
      expect(sorted((await call(listPatients, '/api/patients')).body.data, 'first_name')).toEqual(['Rosa'])
    })

    it('debe rechazar acceso sin autenticación', async () => {
      const refused = {
        'without a session': undefined,
        'with a session signed by somebody else': await sessionToken(ANA, { secret: 'another-secret' }),
        'with an expired session': await sessionToken(ANA, { maxAgeSeconds: -1 }),
      }
      for (const [name, token] of Object.entries(refused)) {
        app.cookies.delete(CONVEX_SESSION_COOKIE_NAME)
        if (token) app.cookies.set(CONVEX_SESSION_COOKIE_NAME, token)
        expect(await call(listPatients, '/api/patients'), name).toEqual({ status: 401, body: { error: 'Unauthorized' } })
      }
    })

    it('debe rechazar acceso sin contexto de clínica', async () => {
      await app.signIn(EVA)
      expect(await call(listPatients, '/api/patients')).toEqual(DENIED)

      // Writing the clinic of another person in the cookie opens nothing
      await app.signIn(EVA, CENTRO)
      expect(await call(listPatients, '/api/patients')).toEqual(DENIED)
    })
  })

  describe('Services API', () => {
    it('debe filtrar servicios por clinic_id', async () => {
      const { status, body } = await call(listServices, '/api/services')
      expect(status).toBe(200)
      expect(body).toHaveLength(1)
      expect(body[0]).toMatchObject({ id: 'service-1', name: 'Limpieza', clinic_id: CENTRO })
    })
  })

  describe('Marketing Platforms API', () => {
    it('debe devolver solo plataformas del sistema O de la clínica actual', async () => {
      const { status, body } = await call(listPlatforms, '/api/marketing/platforms')
      expect(status).toBe(200)
      expect(sorted(body.data, 'display_name')).toEqual(['Meta Ads', 'Volantes'])
      expect(body.data.some((row: Row) => row.is_system && !row.clinic_id)).toBe(true)
      expect(body.data.some((row: Row) => !row.is_system && row.clinic_id === CENTRO)).toBe(true)
    })
  })

  describe('Cross-Clinic Access Prevention', () => {
    it('debe prevenir acceso a datos de otra clínica via URL manipulation', async () => {
      // The id of a patient of Luis in the address, alone and together with the clinic of Luis
      const patientOfLuis = await call(getPatient, `/api/patients/${PATIENT_OF_LUIS}`, { id: PATIENT_OF_LUIS })
      expect(patientOfLuis.status).toBe(404)
      expect(JSON.stringify(patientOfLuis.body)).not.toContain('Pedro')
      expect(await call(getPatient, `/api/patients/${PATIENT_OF_LUIS}?clinicId=${SUR}`, { id: PATIENT_OF_LUIS })).toEqual(DENIED)
      expect(await call(listPatients, `/api/patients?clinicId=${SUR}`)).toEqual(DENIED)

      // With the clinic of Luis in the cookie she stays in one of hers
      await app.signIn(ANA, SUR)
      expect(sorted((await call(listPatients, '/api/patients')).body.data, 'first_name')).toEqual(['Juan', 'María'])
    })
  })

  describe('Workspace Isolation', () => {
    it('debe devolver solo workspaces del usuario propietario', async () => {
      expect((await call(getWorkspace, '/api/workspaces')).body.workspace).toMatchObject({ id: 'workspace-ana', owner_id: ANA })
      expect(sorted((await call(getWorkspace, '/api/workspaces?list=true')).body, 'id')).toEqual(['workspace-ana'])

      app.cookies.set('workspaceId', 'workspace-luis')
      expect((await call(getWorkspace, '/api/workspaces')).body.workspace.owner_id).toBe(ANA)
    })
  })

  describe('Data Modification Security', () => {
    it('debe validar clinic_id en operaciones de escritura', async () => {
      const before = app.rows('patients')
      const body = { first_name: 'Test', last_name: 'Patient', email: 'test@example.com' }

      // Nothing is created in the clinic of Luis, and his patient is not changed nor deleted
      expect(await call(createPatient, '/api/patients', { method: 'POST', body: { ...body, clinic_id: SUR } })).toEqual(DENIED)
      const changes = [
        await call(updatePatient, `/api/patients/${PATIENT_OF_LUIS}`, { method: 'PUT', body, id: PATIENT_OF_LUIS }),
        await call(deletePatient, `/api/patients/${PATIENT_OF_LUIS}`, { method: 'DELETE', id: PATIENT_OF_LUIS }),
      ]
      expect(changes.map(({ status }) => status)).toEqual([404, 404])
      expect(app.rows('patients')).toEqual(before)

      const created = await call(createPatient, '/api/patients', { method: 'POST', body })
      expect(created.status).toBe(200)
      expect(created.body.data.clinic_id).toBe(CENTRO)
      expect(app.row('patients', created.body.data.id)).toMatchObject({ ...body, clinic_id: CENTRO })
    })
  })
})
