import { describe, expect, it } from 'vitest'
import en from '@/messages/en.json'
import es from '@/messages/es.json'
import { authErrorKey, type AuthStep } from './auth-errors'

const server = (reason: string) =>
  new Error(`[Request ID: 69aaa5e7ad8e42fa] Server Error Uncaught Error: ${reason} at retrieveAccount (index.ts:602:9)`)

describe('authErrorKey', () => {
  it.each<[AuthStep, Error, string]>([
    ['signIn', server('InvalidSecret'), 'errors.invalidCredentials'],
    ['signIn', server('InvalidAccountId'), 'errors.invalidCredentials'],
    ['signIn', server('TooManyFailedAttempts'), 'errors.tooManyAttempts'],
    ['signIn', server('Missing API key. Pass it to the constructor `new Resend("re_123")`'), 'errors.codeNotSent'],
    ['signIn', new Error('Failed to fetch'), 'errors.networkError'],
    // What is thrown inside the app, already in the language of the person (lib/api/browser.ts)
    ['signIn', new TypeError(es.connection.offline), 'errors.networkError'],
    ['verify', new TypeError(es.connection.offline), 'errors.networkError'],
    ['signUp', server('Account ana@ejemplo.test already exists'), 'errors.emailExists'],
    ['signUp', server('{"statusCode":403,"message":"The domain is not verified"}'), 'errors.codeNotSent'],
    ['verify', server('Could not verify code'), 'errors.invalidCode'],
    ['reset', server('InvalidAccountId'), 'errors.resetError'],
  ])('%s: explains the reason when the server says it', (step, error, key) => {
    expect(authErrorKey(step, error)).toBe(key)
  })

  it('has a message for each step when production hides the reason', () => {
    const steps: AuthStep[] = ['signIn', 'signUp', 'verify', 'reset', 'newPassword', 'signOut']
    for (const step of steps) {
      const name = authErrorKey(step, new Error('[Request ID: 69aaa5e7ad8e42fa] Server Error')).split('.')[1]
      expect(es.auth.errors, step).toHaveProperty(name)
      expect(en.auth.errors, step).toHaveProperty(name)
    }
  })
})
