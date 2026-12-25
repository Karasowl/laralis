// @vitest-environment node
/** The two steps cannot be turned on, and whoever already had them keeps everything as it was. */
import { authenticator } from 'otplib'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ANA, CENTRO, LUIS, app, call } from '@/tests/helpers/in-memory-app'
import { encryptSecret } from '@/lib/security/totp'
import { POST as confirm } from './confirm/route'
import { GET as status } from './route'
import { POST as setup } from './setup/route'

vi.stubEnv('TOTP_ENCRYPTION_KEY', 'key-of-the-tests')

const PATH = '/api/settings/security/mfa'
const SECRET = authenticator.generateSecret()
const row = (user_id: string, value: object) => ({ id: `security-${user_id}`, user_id, key: 'security', value })
const CREATED = '2026-12-01T00:00:00.000Z'

const stored = [
  // Ana had them on. Luis was in the middle of it.
  row(ANA, { two_factor: { enabled: true, secret: encryptSecret(SECRET), recoveryCodes: ['a', 'b'], verifiedAt: CREATED } }),
  row(LUIS, { two_factor_pending: { secret: encryptSecret(SECRET), createdAt: CREATED } }),
]

const turnOn = async () => [
  await call(setup, `${PATH}/setup`, { method: 'POST' }),
  await call(confirm, `${PATH}/confirm`, { method: 'POST', body: { code: authenticator.generate(SECRET) } }),
]

describe('the two steps', () => {
  beforeEach(() => app.reset({ user_settings: stored }))

  it.each([
    ['somebody who had them on', ANA],
    ['somebody who was turning them on', LUIS],
  ])('are not turned on nor changed for %s', async (_who, userId) => {
    await app.signIn(userId, CENTRO)
    const before = app.rows('user_settings')

    for (const answer of await turnOn()) {
      expect(answer).toEqual({ status: 410, body: { error: 'Not available', code: 'NOT_AVAILABLE' } })
    }
    expect(app.rows('user_settings')).toEqual(before)
  })

  it('still say what each person has', async () => {
    await app.signIn(ANA, CENTRO)
    const { body } = await call(status, PATH)
    expect(body.data).toEqual({ enabled: true, hasPendingSetup: false, recoveryCodesLeft: 2, lastVerifiedAt: CREATED })
  })

  it('ask for a session first', async () => {
    for (const answer of await turnOn()) expect(answer.status).toBe(401)
  })
})
