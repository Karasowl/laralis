// @vitest-environment node
import { expect, it, vi } from 'vitest'

vi.mock('next-intl/server', () => ({
  getTranslations: async (group: string) => (key: string) => `${group}.${key}`,
}))

import { clinicError } from './clinic-error'

it.each([
  ['the session ended', 401, 'auth.errors.sessionError'],
  ['the person was removed from the clinic', 403, 'permissions.denied.description'],
])('explains in the language of the person that %s', async (_case, status, text) => {
  const response = await clinicError({ status })
  expect(response.status).toBe(status)
  expect(await response.json()).toEqual({ error: text, message: text })
})
