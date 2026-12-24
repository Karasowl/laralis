import { NextResponse, type NextRequest } from 'next/server'

/** How long a session lasts when the person asked to be remembered. Without it, it ends with the browser. */
export const REMEMBERED_SESSION_SECONDS = 60 * 60 * 24 * 30

/**
 * Says that the session of this browser is a remembered one. It has to be written by the server: Safari
 * forgets in seven days what a page writes.
 */
export const REMEMBER_COOKIE_NAME = 'laralis_remember'

interface SessionChoice {
  remember: boolean
  /** This request starts to sign in, so it says what the person has just chosen. */
  isNew: boolean
}

interface AuthRequest {
  action?: string
  args?: { refreshToken?: unknown; params?: { code?: unknown; remember?: unknown } }
}

/** What the person chose about the session that this request opens, renews or uses. */
export async function readSessionChoice(request: NextRequest): Promise<SessionChoice> {
  const goesOn = { remember: request.cookies.get(REMEMBER_COOKIE_NAME)?.value === '1', isNew: false }
  if (request.method !== 'POST' || !/^\/api\/auth\/?$/.test(request.nextUrl.pathname)) return goesOn

  const { action, args }: AuthRequest = (await request.clone().json().catch(() => null)) ?? {}
  // Renewing the session and typing the code of an email go on with what was chosen at the start
  const starts = action === 'auth:signIn' && args?.refreshToken === undefined && args?.params?.code === undefined
  return starts ? { remember: args?.params?.remember === true, isNew: true } : goesOn
}

/** The choice travels with the session: it is renewed with it and it leaves with it. */
export function keepSessionChoice<T>(answer: T, request: NextRequest, { remember, isNew }: SessionChoice): T {
  if (!(answer instanceof NextResponse)) return answer
  const session = answer.cookies.getAll().find(({ name }) => name.endsWith('__convexAuthRefreshToken'))
  if (!session) return answer

  // An account that is not confirmed gets its session with the code of the email, and the choice waits for it
  const waitsForCode = isNew && !session.value && answer.ok
  if (remember && (session.value || waitsForCode)) {
    answer.cookies.set(REMEMBER_COOKIE_NAME, '1', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: waitsForCode ? undefined : REMEMBERED_SESSION_SECONDS,
    })
  } else if (request.cookies.has(REMEMBER_COOKIE_NAME)) {
    answer.cookies.set(REMEMBER_COOKIE_NAME, '', { path: '/', maxAge: 0 })
  }
  return answer
}
