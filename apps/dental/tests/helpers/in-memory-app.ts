/**
 * The app as it runs in production, with its database in memory.
 *
 * The routes, the session, the permission rules and the Convex functions are the real ones. Only the
 * cookies that Next.js reads, the connection to Convex and the texts are replaced. Import it before
 * the routes, so that they get the replacements:
 *
 *   import { ANA, CENTRO, app, call } from '@/tests/helpers/in-memory-app'
 *   import { GET } from '@/app/api/patients/route'
 */
import { getFunctionName } from 'convex/server'
import { convexToJson, jsonToConvex, type Value } from 'convex/values'
import { NextRequest } from 'next/server'
import { vi } from 'vitest'
import * as access from '@/convex/lib/access'
import { createFakeCtx, runHandler } from '@/convex/lib/fakeDb.test-helper'
import * as reads from '@/convex/lib/reads'
import * as migration from '@/convex/migration'
import { CONVEX_SESSION_COOKIE_NAME, createConvexSessionToken } from '@/lib/auth/convex-session'

/** Rows and answers have a different shape in each table and route, and the tests look at both. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any
export type Row = Record<string, Json>

// Ana owns two clinics in one workspace. Luis owns another workspace. Eva has an account and no clinic.
export const ANA = 'a0000000-0000-4000-8000-000000000001'
export const LUIS = 'a0000000-0000-4000-8000-000000000002'
export const EVA = 'a0000000-0000-4000-8000-000000000003'
export const CENTRO = 'c0000000-0000-4000-8000-000000000001'
export const NORTE = 'c0000000-0000-4000-8000-000000000002'
export const SUR = 'c0000000-0000-4000-8000-000000000003'

const PEOPLE: Record<string, Row[]> = {
  workspaces: [
    { id: 'workspace-ana', owner_id: ANA, name: 'Dental Ana', status: 'active', onboarding_completed: true },
    { id: 'workspace-luis', owner_id: LUIS, name: 'Dental Luis', status: 'active', onboarding_completed: true },
  ],
  workspace_users: [
    { id: 'member-ana', workspace_id: 'workspace-ana', user_id: ANA, role: 'owner', is_active: true },
    { id: 'member-luis', workspace_id: 'workspace-luis', user_id: LUIS, role: 'owner', is_active: true },
  ],
  clinics: [
    { id: CENTRO, workspace_id: 'workspace-ana', name: 'Centro', is_active: true },
    { id: NORTE, workspace_id: 'workspace-ana', name: 'Norte', is_active: true },
    { id: SUR, workspace_id: 'workspace-luis', name: 'Sur', is_active: true },
  ],
}

const SESSION_SECRET = 'session-secret-of-the-tests'
const BRIDGE_SECRET = 'bridge-secret-of-the-tests'
for (const [name, value] of Object.entries({
  AUTH_BACKEND: 'convex',
  DATA_READ_BACKEND: 'convex',
  DATA_WRITE_MODE: 'convex',
  CONVEX_AUTH_SESSION_SECRET: SESSION_SECRET,
  CONVEX_AUTH_BRIDGE_SECRET: BRIDGE_SECRET,
})) vi.stubEnv(name, value)

// Nothing may leave: no message to a person and no call to a real service
vi.stubGlobal('fetch', async () => {
  throw new Error('These tests have no network')
})

const convexModules: Record<string, Record<string, unknown>> = { 'lib/access': access, 'lib/reads': reads, migration }
let database = createFakeCtx({})

/** What a value looks like after the trip: Convex refuses what it cannot carry and drops undefined. */
const travel = (value: unknown) => jsonToConvex(convexToJson((value ?? null) as Value))

async function runConvexFunction(reference: Parameters<typeof getFunctionName>[0], args: Row) {
  const [path, name] = getFunctionName(reference).split(':')
  const registered = convexModules[path]?.[name]
  if (!registered) throw new Error(`Could not find public function for '${path}:${name}'`)
  return travel(await runHandler(registered, database, travel(args) as Row))
}

vi.mock('@/lib/convex/client', () => ({
  getConvexBridgeSecret: () => BRIDGE_SECRET,
  getConvexHttpClient: () => ({ query: runConvexFunction, mutation: runConvexFunction }),
  createSignedInConvexClient: () => null,
}))
// Supabase does not answer in production, so a route that asks it is broken
vi.mock('@/lib/supabaseAdmin', () => ({
  supabaseAdmin: new Proxy({}, {
    get() {
      throw new Error('Supabase does not answer')
    },
  }),
}))
vi.mock('@convex-dev/auth/nextjs/server', () => ({ convexAuthNextjsToken: async () => undefined }))
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'es',
  getTranslations: async () => Object.assign((key: string) => key, { has: () => true }),
}))

/** The browser of the person keeps them from one request to the next. */
const cookies = new Map<string, string>()
const newRequestCookies = () => ({
  get: (name: string) => (cookies.has(name) ? { name, value: cookies.get(name) } : undefined),
  getAll: () => Array.from(cookies, ([name, value]) => ({ name, value })),
  set: (name: string, value: string) => void cookies.set(name, value),
  delete: (name: string) => void cookies.delete(name),
})
// The access of a person is remembered while this object lives, as in Next.js, where each request has its own
let requestCookies = newRequestCookies()
vi.mock('next/headers', () => ({ cookies: () => requestCookies }))

export const app = {
  cookies,
  /** Starts again: only the people, their clinics and these rows, with nobody signed in. */
  reset(tables: Record<string, Row[]> = {}) {
    cookies.clear()
    const withLegacyId = (rows: Row[]) => rows.map((row) => ({ legacyId: row.id, ...row }))
    database = createFakeCtx(
      Object.fromEntries(Object.entries({ ...PEOPLE, ...tables }).map(([name, rows]) => [name, withLegacyId(rows)]))
    )
  },
  /** Signs in and, with a clinic, leaves it selected on screen. */
  async signIn(userId: string, clinicId?: string) {
    cookies.clear()
    cookies.set(CONVEX_SESSION_COOKIE_NAME, await sessionToken(userId))
    if (clinicId) cookies.set('clinicId', clinicId)
  },
  /** What is stored. */
  rows: (table: string): Row[] => structuredClone(database.stored[table] ?? []),
  row: (table: string, id: string): Row | undefined => app.rows(table).find((row) => row.id === id),
}

/** A session cookie. With other values it is one that the app has to refuse. */
export const sessionToken = (userId: string, { secret = SESSION_SECRET, maxAgeSeconds = 3600 } = {}) =>
  createConvexSessionToken({ sub: userId, email: `${userId}@laralis.test` }, secret, maxAgeSeconds)

type Route = (request: NextRequest, context: { params: Json }) => Promise<Response>

/** One request to a route, as the browser sends it. */
export async function call(
  route: Route,
  path: string,
  { method = 'GET', body, id }: { method?: string; body?: Row; id?: string } = {}
): Promise<{ status: number; body: Json }> {
  requestCookies = newRequestCookies()
  const request = new NextRequest(`http://localhost${path}`, { method, body: body && JSON.stringify(body) })
  const response = await route(request, { params: { id } })
  return { status: response.status, body: await response.json() }
}
