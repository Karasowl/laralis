import { describe, expect, it } from 'vitest'
import { BACKUP_TABLES, clinicSettings, planRestore, restoredClinic, withoutCredentials } from './restore-plan'

const NOW = '2026-12-23T18:00:00.000Z'
const patient = (id: string, extra = {}) => ({ id, clinic_id: 'a', first_name: 'Ana', ...extra })
const base = { clinicId: 'a', format: 2, mode: 'replace' as const, now: NOW }

describe('restore plan', () => {
  it('goes back to the exact rows of the backup and touches nothing that did not change', () => {
    const plan = planRestore({
      ...base,
      data: { patients: [patient('same', { phone: null }), patient('changed'), patient('deleted')], prescriptions: [] },
      current: {
        patients: [patient('same'), patient('changed', { first_name: 'Other' }), patient('new')],
        prescriptions: [{ id: 'later', clinic_id: 'a' }],
      },
    })

    expect(plan.operations).toEqual([
      { op: 'put', table: 'patients', row: patient('changed') },
      { op: 'put', table: 'patients', row: patient('deleted') },
      { op: 'delete', table: 'patients', id: 'new' },
      { op: 'delete', table: 'prescriptions', id: 'later' },
    ])
    expect(plan.restored.patients).toBe(3)
    expect(plan.removed).toEqual({ patients: 1, prescriptions: 1 })
  })

  it('never writes rows of another clinic nor the ones shared by all', () => {
    const plan = planRestore({
      ...base,
      data: {
        categories: [
          { id: 'mine', clinic_id: 'a' },
          { id: 'shared', clinic_id: null },
          { id: 'foreign', clinic_id: 'b' },
        ],
        services: [{ id: 'service', clinic_id: 'a' }],
        service_supplies: [
          { id: 'recipe', service_id: 'service' },
          { id: 'foreign-recipe', service_id: 'service-b' },
        ],
      } as never,
      current: {},
    })

    expect(plan.operations.map((operation) => (operation.op === 'put' ? operation.row.id : operation.id))).toEqual([
      'mine',
      'service',
      'recipe',
    ])
  })

  it('does not send again a reminder that was sent, cancelled or is late', () => {
    const reminder = (id: string, extra: object) => ({ id, clinic_id: 'a', status: 'pending', ...extra })
    const plan = planRestore({
      ...base,
      data: {
        scheduled_reminders: [
          reminder('sent-later', { scheduled_for: '2026-12-22T10:00:00.000Z' }),
          reminder('late', { scheduled_for: '2026-12-22T10:00:00.000Z' }),
          reminder('future', { scheduled_for: '2026-12-30T10:00:00.000Z' }),
        ],
      },
      current: { scheduled_reminders: [reminder('sent-later', { status: 'sent' })] },
    })

    expect(plan.operations).toMatchObject([
      { op: 'put', row: { id: 'late', status: 'cancelled' } },
      { op: 'put', row: { id: 'future', status: 'pending' } },
    ])
  })

  it('keeps the record of what was sent after the backup', () => {
    const plan = planRestore({
      ...base,
      data: { email_notifications: [{ id: 'old', clinic_id: 'a' }] },
      current: { email_notifications: [{ id: 'new', clinic_id: 'a' }] },
    })
    expect(plan.operations).toEqual([{ op: 'put', table: 'email_notifications', row: { id: 'old', clinic_id: 'a' } }])
  })

  it('ignores access and connections even when an old backup brings them', () => {
    for (const table of ['clinic_users', 'invitations', 'clinic_google_calendar', 'push_subscriptions']) {
      expect(BACKUP_TABLES).not.toContain(table)
      expect(planRestore({ ...base, data: { [table]: [{ id: 'x', clinic_id: 'a' }] }, current: {} }).operations).toEqual([])
    }
  })

  it('does not delete recipes because of an old backup that never saved them', () => {
    const current = { services: [{ id: 's', clinic_id: 'a' }], service_supplies: [{ id: 'recipe', service_id: 's' }] }
    const data = { services: [{ id: 's', clinic_id: 'a' }], supplies: [], service_supplies: [] }

    expect(planRestore({ ...base, format: 1, data, current }).operations).toEqual([])
    expect(planRestore({ ...base, format: 2, data, current }).operations).toHaveLength(1)
  })

  it('keeps today what an old backup may not have been able to read, and what hangs from it', () => {
    const current = {
      patients: [patient('p')],
      expenses: [{ id: 'e', clinic_id: 'a' }],
      prescriptions: [{ id: 'today', clinic_id: 'a' }],
      prescription_items: [{ id: 'i-today', prescription_id: 'today' }],
    }
    const data = {
      patients: [],
      expenses: [{ id: 'e2', clinic_id: 'a' }],
      prescriptions: [],
      prescription_items: [{ id: 'i-lost', prescription_id: 'lost' }, { id: 'i-back', prescription_id: 'today' }],
    }
    const old = planRestore({ ...base, format: 1, data, current })
    expect(old.operations).toEqual([
      { op: 'put', table: 'expenses', row: data.expenses[0] },
      { op: 'put', table: 'prescription_items', row: data.prescription_items[1] },
      { op: 'delete', table: 'expenses', id: 'e' },
    ])
    expect(old.kept).toEqual(['patients', 'prescriptions', 'prescription_items'])
    // A backup of today says "none" when there were none
    expect(planRestore({ ...base, data, current }).removed).toMatchObject({ patients: 1, prescriptions: 1 })
  })

  it('does not empty a table because the one it hangs from was not asked for', () => {
    const current = { prescriptions: [{ id: 'r', clinic_id: 'a' }], prescription_items: [{ id: 'new', prescription_id: 'r' }] }
    const data = { prescription_items: [{ id: 'old', prescription_id: 'r' }] }
    expect(planRestore({ ...base, data, current }).operations).toEqual([
      { op: 'put', table: 'prescription_items', row: data.prescription_items[0] },
    ])
  })

  describe('what the patients have in favor', () => {
    const treatment = (extra = {}) => ({ id: 't', clinic_id: 'a', status: 'completed', amount_paid_cents: 100000, ...extra })
    const credit = { id: 'credit', clinic_id: 'a', treatment_id: 't', amount_cents: 100000 }
    // It was cancelled today, and what was paid stayed in favor of the patient
    const current = { treatments: [treatment({ status: 'cancelled', amount_paid_cents: 0 })], patient_credits: [credit] }

    it('leaves with the treatments, because a backup from before nobody had any does not say so', () => {
      for (const format of [1, 2]) {
        const plan = planRestore({ ...base, format, data: { treatments: [treatment()] }, current })
        expect(plan.operations).toEqual([
          { op: 'put', table: 'treatments', row: treatment() },
          { op: 'delete', table: 'patient_credits', id: 'credit' },
        ])
        expect(plan.removed).toEqual({ patient_credits: 1 })
        expect(plan.kept).toEqual([])
      }
    })

    it('stays while the treatments stay', () => {
      expect(planRestore({ ...base, data: { patients: [] }, current }).operations).toEqual([])
      expect(planRestore({ ...base, format: 1, data: { treatments: [] }, current }).operations).toEqual([])
      expect(planRestore({ ...base, mode: 'merge', data: { treatments: [treatment()] }, current }).operations).toEqual([])
    })

    it('goes back to what a newer backup says', () => {
      const saved = { treatments: current.treatments, patient_credits: [credit] }
      const today = { treatments: current.treatments, patient_credits: [credit, { ...credit, id: 'used', amount_cents: -60000 }] }
      expect(planRestore({ ...base, data: saved, current: today }).operations).toEqual([
        { op: 'delete', table: 'patient_credits', id: 'used' },
      ])
    })
  })

  it('only adds what is missing in merge mode', () => {
    const plan = planRestore({
      ...base,
      mode: 'merge',
      data: { patients: [patient('changed'), patient('deleted')] },
      current: { patients: [patient('changed', { first_name: 'Other' }), patient('new')] },
    })
    expect(plan.operations).toEqual([{ op: 'put', table: 'patients', row: patient('deleted') }])
  })
})

describe('clinic settings in a backup', () => {
  const clinic = {
    id: 'a',
    workspace_id: 'ws',
    is_active: true,
    name: 'Centro',
    booking_config: { enabled: true },
    notification_settings: { sms: { enabled: true, twilio_auth_token: 'today' }, whatsapp: { dialog360_api_key: 'today' } },
  }

  it('leaves credentials out at any depth', () => {
    expect(JSON.stringify(clinicSettings(clinic))).not.toContain('today')
    expect(withoutCredentials({ a: [{ refresh_token: 'x', ok: 1 }] })).toEqual({ a: [{ ok: 1 }] })
  })

  it('recovers the settings without losing the credentials of today nor the identity', () => {
    const saved = clinicSettings({ ...clinic, name: 'Before', booking_config: { enabled: false } })
    const restored = restoredClinic({ ...clinic, global_discount_config: { enabled: true } }, saved)

    expect(restored).toMatchObject({ id: 'a', workspace_id: 'ws', name: 'Before', booking_config: { enabled: false } })
    expect(restored?.notification_settings).toEqual(clinic.notification_settings)
    expect(restored).not.toHaveProperty('global_discount_config')
  })

  it('does not mix the account of the backup with the key of another one', () => {
    const sms = (account: string) => ({ notification_settings: { sms: { enabled: true, twilio_account_sid: account } } })
    const today = { ...clinic, notification_settings: { sms: { enabled: false, twilio_account_sid: 'new', twilio_auth_token: 'new-key' } } }
    expect(restoredClinic(today, { name: 'Before', ...sms('old') })?.notification_settings).toEqual(today.notification_settings)
  })

  it('keeps an account that was connected after the backup', () => {
    for (const before of [{ email_enabled: true }, null, undefined]) {
      const restored = restoredClinic({ ...clinic }, { name: 'Before', notification_settings: before })
      expect(restored?.notification_settings).toMatchObject(clinic.notification_settings)
    }
  })

  it('has nothing to do when the settings are the same', () => {
    expect(restoredClinic(clinic, clinicSettings(clinic))).toBeNull()
  })
})
