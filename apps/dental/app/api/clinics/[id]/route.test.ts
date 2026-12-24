// @vitest-environment node
/** Whoever may change the settings edits a clinic. Only the owner of the workspace deletes it. */
import { beforeEach, describe, expect, it } from 'vitest'
import { ANA, CENTRO, LUIS, NORTE, app, call, type Row } from '@/tests/helpers/in-memory-app'
import { DELETE, PUT } from './route'

const PATH = `/api/clinics/${NORTE}`
const remove = () => call(DELETE, PATH, { method: 'DELETE', id: NORTE })
const change = (body: Row) => call(PUT, PATH, { method: 'PUT', id: NORTE, body })

const member = (id: string, workspace_id: string, user_id: string, role: string, extra: Row = {}) => ({
  id, workspace_id, user_id, role, is_active: true, ...extra,
})

/** Luis has his own workspace and also works in the one of Ana. */
const startWith = (role: string, extra?: Row) => {
  app.reset({
    workspace_users: [
      member('member-ana', 'workspace-ana', ANA, 'owner'),
      member('member-luis', 'workspace-luis', LUIS, 'owner'),
      member('luis-with-ana', 'workspace-ana', LUIS, role, extra),
    ],
    role_permissions: [
      { id: 'grant-1', role: 'admin', scope: 'workspace', resource: 'settings', action: 'edit', allowed: true },
    ],
    patients: [
      { id: 'patient-norte', clinic_id: NORTE, first_name: 'Rosa', last_name: 'Prueba' },
      { id: 'patient-centro', clinic_id: CENTRO, first_name: 'Juan', last_name: 'Prueba' },
    ],
  })
}

const isComplete = () => Boolean(app.row('clinics', NORTE) && app.row('patients', 'patient-norte'))

describe.each([
  ['an administrator', 'admin', undefined],
  ['a super administrator', 'super_admin', undefined],
  ['someone called owner in the team, who does not own the workspace', 'owner', undefined],
  ['someone who was given every permission of the settings', 'viewer', {
    custom_permissions: { settings_u2e_edit: true, settings_u2e_view: true, workspace_u2e_delete: true },
  }],
])('%s', (_who, role, extra) => {
  beforeEach(async () => {
    startWith(role, extra)
    await app.signIn(LUIS, NORTE)
  })

  it('cannot delete a clinic, and nothing of it is lost', async () => {
    expect((await remove()).status).toBe(403)
    expect(isComplete()).toBe(true)
  })

  it('still changes its details', async () => {
    expect((await change({ name: 'Norte nueva' })).status).toBe(200)
    expect(app.row('clinics', NORTE)?.name).toBe('Norte nueva')
  })
})

it('the owner deletes a clinic with what it had, and only that one', async () => {
  startWith('admin')
  await app.signIn(ANA, CENTRO)
  expect((await remove()).status).toBe(200)
  expect(app.row('clinics', NORTE)).toBeUndefined()
  expect(app.rows('patients').map((row) => row.id)).toEqual(['patient-centro'])
  expect(app.row('clinics', CENTRO)).toBeDefined()
})

it('somebody without a session gets no further', async () => {
  startWith('admin')
  expect((await remove()).status).toBe(401)
  expect(isComplete()).toBe(true)
})
