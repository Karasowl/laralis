// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { NextResponse } from 'next/server'
import { restoreRedirect } from './session-redirect'

const page = 'https://app.test/patients'

/** What @convex-dev/auth does with the answer of the app when it also has to change the cookies. */
function answerOfTheLibrary(answer: NextResponse) {
  const copy = NextResponse.next(answer)
  copy.cookies.set('__Host-__convexAuthJWT', '', { path: '/', secure: true, httpOnly: true, expires: 0 })
  return copy
}

describe('restoreRedirect', () => {
  it('goes to the sign-in page and clears the session that ended', () => {
    const broken = answerOfTheLibrary(NextResponse.redirect(new URL('/auth/login', page)))
    expect(broken.status).toBe(200)

    const answer = restoreRedirect(broken, page) as NextResponse

    expect(answer.status).toBe(307)
    expect(answer.headers.get('location')).toBe('https://app.test/auth/login')
    expect(answer.headers.get('x-middleware-next')).toBeNull()
    const cookie = answer.headers.getSetCookie().find((value) => value.startsWith('__Host-__convexAuthJWT='))
    expect(cookie).toMatch(/Secure/i)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/Expires=Thu, 01 Jan 1970/i)
  })

  it('leaves every other answer as it is', () => {
    const next = answerOfTheLibrary(NextResponse.next())
    const redirect = NextResponse.redirect(new URL('/', page))

    expect(restoreRedirect(next, page)).toBe(next)
    expect(restoreRedirect(redirect, page)).toBe(redirect)
    expect(restoreRedirect(undefined, page)).toBeUndefined()
  })
})
