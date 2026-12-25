// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse, type NextFetchEvent } from 'next/server'

const TOKEN = '__Host-__convexAuthJWT'
const REFRESH_TOKEN = '__Host-__convexAuthRefreshToken'

// The library only loads inside Next.js. This is what it does with a session and with its cookies.
type Gate = (request: NextRequest, context: { convexAuth: { isAuthenticated: () => Promise<boolean> } }) => unknown
vi.mock('@convex-dev/auth/nextjs/server', () => ({
  convexAuthNextjsMiddleware: (gate: Gate, options: { cookieConfig?: { maxAge: number | null } }) => {
    const write = (answer: NextResponse, value: string | null) => {
      const lasts = value === null ? { expires: 0 } : { maxAge: options.cookieConfig?.maxAge ?? undefined }
      for (const name of [TOKEN, REFRESH_TOKEN]) {
        answer.cookies.set(name, value ?? '', { path: '/', secure: true, httpOnly: true, ...lasts })
      }
      return answer
    }
    return async (request: NextRequest) => {
      if (request.method === 'POST') {
        const { action, args } = await request.json()
        if (action === 'auth:signOut') return write(NextResponse.json(null), null)
        if (args.params?.password === 'wrong') return write(NextResponse.json({ error: 'InvalidSecret' }, { status: 400 }), null)
        // An account that is not confirmed yet gets a code by email and no session
        if (args.params?.password === 'not confirmed') return write(NextResponse.json({ tokens: null }), null)
        return write(NextResponse.json({ tokens: {} }), 'open')
      }
      const session = request.cookies.get(REFRESH_TOKEN)?.value
      const isAuthenticated = async () => session === 'open' || session === 'to renew'
      const answer = ((await gate(request, { convexAuth: { isAuthenticated } })) ?? NextResponse.next()) as NextResponse
      if (session === 'to renew') return write(NextResponse.next(answer), 'open')
      return session === 'ended' ? write(NextResponse.next(answer), null) : answer
    }
  },
  nextjsMiddlewareRedirect: (request: NextRequest, route: string) => NextResponse.redirect(new URL(route, request.url)),
}))

const send = async (path: string, init: { cookies?: string; body?: object } = {}) => {
  const { default: middleware } = await import('./middleware')
  const request = new NextRequest(`https://app.test${path}`, {
    method: init.body ? 'POST' : 'GET',
    headers: { cookie: init.cookies ?? '' },
    body: init.body ? JSON.stringify(init.body) : undefined,
  })
  return (await middleware(request, {} as NextFetchEvent)) as NextResponse | undefined
}

const open = async (path: string) => (await send(path))?.headers.get('location') ?? null

/** Keeps the cookies from one page to the next and, when it closes, only those with a date. */
class Browser {
  constructor(private kept = new Map<string, { value: string; hasDate: boolean }>()) {}

  private receive(answer: NextResponse | undefined) {
    for (const line of answer?.headers.getSetCookie() ?? []) {
      const [, name, value] = line.match(/^([^=]+)=([^;]*)/)!
      if (value) this.kept.set(name, { value, hasDate: /Max-Age=2592000/.test(line) })
      else this.kept.delete(name)
    }
    return answer
  }

  private request = async (path: string, body?: object) =>
    this.receive(await send(path, { body, cookies: Array.from(this.kept, ([name, { value }]) => `${name}=${value}`).join('; ') }))

  private act = (action: string, args: object) => this.request('/api/auth', { action, args })

  signIn = (params: object) => this.act('auth:signIn', { provider: 'password', params: { flow: 'signIn', password: 'right', ...params } })
  writeCode = () => this.act('auth:signIn', { provider: 'password', params: { flow: 'email-verification', code: '12345678' } })
  renew = () => this.act('auth:signIn', { refreshToken: 'dummy' })
  signOut = () => this.act('auth:signOut', {})

  /** What they see when they open the app. */
  async panel() {
    const location = (await this.request('/'))?.headers.get('location')
    return location ? new URL(location).pathname : 'the panel'
  }

  becomes(session: 'to renew' | 'ended') {
    this.kept.get(REFRESH_TOKEN)!.value = session
  }

  close() {
    this.kept.forEach(({ hasDate }, name) => {
      if (!hasDate) this.kept.delete(name)
    })
  }

  has = (name: string) => this.kept.has(name)
}

const SIGN_IN_PAGE = '/auth/login'

describe.each(['convex', 'dual'])('with AUTH_BACKEND=%s', (backend) => {
  beforeEach(() => {
    vi.stubEnv('AUTH_BACKEND', backend)
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '')
  })
  afterEach(() => vi.unstubAllEnvs())

  describe('a page opened without a session', () => {
    it('asks to sign in and remembers the page the person wanted', async () => {
      expect(await open('/expenses')).toBe('https://app.test/auth/login?redirectTo=%2Fexpenses')
    })

    it('leaves the pages that anyone can open', async () => {
      expect(await open('/auth/login?redirectTo=%2Fexpenses')).toBeNull()
      expect(await open('/privacy')).toBeNull()
    })
  })

  describe('"Remember me"', () => {
    it('is still signed in after closing the browser, also when the session was renewed in between', async () => {
      const browser = new Browser()
      await browser.signIn({ remember: true })
      browser.close()
      expect(await browser.panel()).toBe('the panel')

      browser.becomes('to renew')
      expect(await browser.panel()).toBe('the panel')
      await browser.renew()
      browser.close()
      expect(await browser.panel()).toBe('the panel')
    })

    it('ends with the browser when it is not marked, also when the session was renewed in between', async () => {
      const browser = new Browser()
      await browser.signIn({ remember: false })
      expect(await browser.panel()).toBe('the panel')
      await browser.renew()
      browser.becomes('to renew')
      expect(await browser.panel()).toBe('the panel')

      browser.close()
      expect(await browser.panel()).toBe(SIGN_IN_PAGE)
    })

    it('waits for the code of the email when the account is not confirmed yet', async () => {
      const browser = new Browser()
      await browser.signIn({ password: 'not confirmed', remember: true })
      await browser.writeCode()
      browser.close()
      expect(await browser.panel()).toBe('the panel')
    })

    it('is not inherited by whoever signs in next', async () => {
      const browser = new Browser()
      await browser.signIn({ remember: true })
      browser.becomes('ended')
      expect(await browser.panel()).toBe(SIGN_IN_PAGE)
      await browser.writeCode()
      browser.close()
      expect(await browser.panel()).toBe(SIGN_IN_PAGE)

      await browser.signIn({ remember: true })
      await browser.signIn({ password: 'wrong' })
      await browser.signIn({ remember: false })
      browser.close()
      expect(await browser.panel()).toBe(SIGN_IN_PAGE)
    })

    it.each([true, false])('is signed out for good when remember is %s', async (remember) => {
      const browser = new Browser()
      await browser.signIn({ remember })
      await browser.signOut()
      expect(await browser.panel()).toBe(SIGN_IN_PAGE)
      await browser.writeCode()
      browser.close()
      expect(await browser.panel()).toBe(SIGN_IN_PAGE)
    })

    it('does not sign out who was already in before it worked', async () => {
      const browser = new Browser(new Map([TOKEN, REFRESH_TOKEN].map((name) => [name, { value: 'open', hasDate: false }])))
      expect(await browser.panel()).toBe('the panel')
      browser.becomes('to renew')
      expect(await browser.panel()).toBe('the panel')
      await browser.renew()
      expect(await browser.panel()).toBe('the panel')
    })

    it('never lets the page write or read the choice', async () => {
      const lines = (await send('/api/auth', {
        body: { action: 'auth:signIn', args: { params: { password: 'right', remember: true } } },
      }))!.headers.getSetCookie()
      const choice = lines.find((line) => !line.includes('convexAuth'))
      expect(choice).toMatch(/HttpOnly/i)
      expect(choice).toMatch(/SameSite=lax/i)
    })
  })
})
