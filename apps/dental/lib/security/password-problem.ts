import { NextResponse } from 'next/server'
import type { PasswordAnswer } from './account'

/** The answer when the password of the person was not confirmed, or null when it was. */
export function passwordProblem(answer: PasswordAnswer): NextResponse | null {
  if (answer === 'OK') return null
  if (answer === 'TOO_MANY') {
    return NextResponse.json({ error: 'Too many attempts', code: 'TOO_MANY_ATTEMPTS' }, { status: 429 })
  }
  return NextResponse.json({ error: 'Wrong password', code: 'WRONG_PASSWORD' }, { status: 400 })
}
