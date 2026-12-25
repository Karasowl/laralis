/** What the person was doing when it failed. */
export type AuthStep = 'signIn' | 'signUp' | 'verify' | 'reset' | 'newPassword' | 'signOut'

const WHEN_THE_REASON_IS_UNKNOWN: Record<AuthStep, string> = {
  signIn: 'errors.signInError',
  signUp: 'errors.signUpError',
  verify: 'errors.invalidCode',
  reset: 'errors.resetError',
  newPassword: 'errors.newPasswordError',
  signOut: 'errors.signOutError',
}

/**
 * Turns an error of the sign-in service into the key (inside "auth") of a message a person can use.
 *
 * Only a development server says the reason. In production it answers "Server Error" to everything,
 * so the message of each step has to be true whatever the reason was.
 */
export function authErrorKey(step: AuthStep, error: unknown): string {
  const text = error instanceof Error ? error.message : String(error ?? '')

  // Every browser throws a TypeError when no answer arrives. Its text does not help: lib/api/browser.ts
  // changes it for one in the language of the person.
  if (error instanceof TypeError) return 'errors.networkError'
  if (/failed to fetch|networkerror|load failed|network request/i.test(text)) return 'errors.networkError'
  if (/TooManyFailedAttempts/i.test(text)) return 'errors.tooManyAttempts'
  if (/already (exists|registered)|user already/i.test(text)) return 'errors.emailExists'
  // The account is fine, what failed is the email with the code
  if (/resend|missing api key|"?statusCode"?/i.test(text)) return 'errors.codeNotSent'
  if (/could not verify code/i.test(text)) return 'errors.invalidCode'
  if (step === 'signIn' && /InvalidSecret|InvalidAccountId|invalid login credentials/i.test(text)) {
    return 'errors.invalidCredentials'
  }
  return WHEN_THE_REASON_IS_UNKNOWN[step]
}
