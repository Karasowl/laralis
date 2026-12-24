/**
 * How the browser talks to /api.
 *
 * The shared hooks ask through getJson and sendJson, so a request that fails, repeats or arrives late
 * is solved once and not in every hook. watchApiRequests looks after the requests that the screens make
 * on their own with fetch. What is on screen and what is remembered lives in browser-cache.ts.
 */

import { TAB_CLINIC_HEADER } from '@/lib/tab-clinic'

/** Who is signed in, their clinics and what they can do in the active one. */
export const SESSION_URL = '/api/permissions/session'

type Translate = (key: string, values?: Record<string, any>) => string

/** A request that did not work. The status is 0 when no answer arrived. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly body: Record<string, any> = {}) {
    super(serverMessage(body) ?? `HTTP ${status}`)
    this.name = 'ApiError'
  }

  /** The connection or the server failed, so the same request can work in a moment. */
  get passing() {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500
  }
}

function serverMessage(body: Record<string, any>): string | undefined {
  return [body.message, body.error, body.error?.message].find((text) => typeof text === 'string' && text !== '')
}

// Codes that the API answers instead of a text, so each language can explain them.
const MESSAGE_BY_CODE: Record<string, string> = {
  DUPLICATE_PATIENT_NAME: 'patients.errors.duplicate_name_detail',
  DUPLICATE_PATIENT_EMAIL: 'patients.errors.duplicate_email_detail',
}
const MESSAGE_BY_STATUS: Record<number, string> = {
  0: 'connection.offline',
  401: 'connection.signedOut',
  403: 'connection.forbidden',
}

/** What to tell the person, in their language whenever the text of the server is not meant for them. */
export function requestErrorMessage(error: unknown, t: Translate): string {
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : t('connection.server')

  const code = MESSAGE_BY_CODE[String(error.body.error)]
  if (code) return t(code, error.body.data ?? {})
  const status = MESSAGE_BY_STATUS[error.status]
  if (status) return t(status)
  return error.passing || !serverMessage(error.body) ? t('connection.server') : error.message
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export interface SendOptions {
  method?: string
  body?: unknown
  headers?: Record<string, string>
  /** To stop waiting. It fails as when no answer arrives. */
  signal?: AbortSignal
}

/** Sends a change and returns what the API answered. Never repeats it: it could be saved twice. */
export async function sendJson<T = unknown>(url: string, options: SendOptions = {}): Promise<T> {
  const { method = 'POST', body, headers, signal } = options
  const text = await request(url, {
    method,
    signal,
    headers: { 'Content-Type': 'application/json', ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  try {
    return (text ? JSON.parse(text) : null) as T
  } catch {
    return text as T
  }
}

async function request(url: string, init: RequestInit): Promise<string> {
  let response: Response
  let text: string
  try {
    response = await fetch(url, { credentials: 'include', ...init })
    text = await response.text()
  } catch {
    throw new ApiError(0)
  }
  if (response.ok) return text

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    // An error page of the hosting, which says nothing to the person.
  }
  throw new ApiError(response.status, body && typeof body === 'object' ? body : {})
}

const GET_TIMEOUT_MS = 30_000
/** In characters. A clinic with ten years of treatments fits, and a small phone does not run out of memory. */
const MAX_REMEMBERED = 20_000_000

/** Goes up every time that what was asked before may no longer be true. */
let version = 0
const inFlight = new Map<string, Promise<unknown>>()
const answers = new Map<string, { text: string; body: unknown; version: number; at: number }>()

/**
 * Loads an address of the API.
 *
 * Equal requests at the same time travel once. Without connection it waits for it and goes on by
 * itself. An answer that crossed with a change is asked for again, because it may not include it.
 * While the content does not change, the same object is returned.
 */
export function getJson<T = unknown>(url: string): Promise<T> {
  return load<T>(url, true)
}

/**
 * The same, for who waits for the answer to go on. Without connection it fails instead of waiting,
 * so a form is not left saving forever. What is on screen still loads by itself when it is back.
 */
export function getJsonNow<T = unknown>(url: string): Promise<T> {
  return load<T>(url, false)
}

async function load<T>(url: string, waits: boolean): Promise<T> {
  for (;;) {
    const askedAt = version
    const body = (await (waits ? whenConnected(() => ask(url)) : ask(url))) as T
    if (askedAt === version) return body
  }
}

/** Repeats what failed for lack of connection when it is back, however long it takes. */
async function whenConnected<T>(attempt: () => Promise<T>): Promise<T> {
  for (;;) {
    try {
      return await attempt()
    } catch (error) {
      const gotNoAnswer = error instanceof TypeError || (error instanceof ApiError && error.status === 0)
      if (!gotNoAnswer || navigator.onLine !== false) throw error
      await untilOnline()
    }
  }
}

function ask(url: string): Promise<unknown> {
  const running = inFlight.get(url)
  if (running) return running

  const asked = receive(url, version).finally(() => {
    if (inFlight.get(url) === asked) inFlight.delete(url)
  })
  inFlight.set(url, asked)
  return asked
}

async function receive(url: string, askedAt: number): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), GET_TIMEOUT_MS)
  let text: string
  try {
    text = await request(url, { signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }

  const known = answers.get(url)
  let body: unknown
  try {
    body = known?.text === text ? known.body : text ? JSON.parse(text) : null
  } catch {
    throw new ApiError(502)
  }
  // One that was overtaken by a newer request is not worth keeping.
  if (known && known.version > askedAt) return body
  answers.delete(url)
  answers.set(url, { text, body, version: askedAt, at: Date.now() })
  forgetOldest()
  await theOthers()
  return body
}

/** Enough for the answers of a screen to arrive, and too short to be noticed. */
const TOGETHER_MS = 50
let arrived: Array<() => void> = []
let delivery: ReturnType<typeof setTimeout> | undefined

/**
 * Waits a moment for the other answers on their way. A screen asks for several things at once, and to
 * deliver them one by one is to draw all of it for each one, which a slow phone takes a second to do.
 */
function theOthers(): Promise<void> {
  return new Promise((resolve) => {
    arrived.push(resolve)
    if (arrived.length >= inFlight.size) deliver()
    else delivery ??= setTimeout(deliver, TOGETHER_MS)
  })
}

function deliver() {
  clearTimeout(delivery)
  delivery = undefined
  const ready = arrived
  arrived = []
  ready.forEach((resolve) => resolve())
}

/** The newest always stays, whatever its size. */
function forgetOldest() {
  const oldestFirst = Array.from(answers.entries())
  let size = oldestFirst.reduce((total, [, answer]) => total + answer.text.length, 0)
  for (const [url, answer] of oldestFirst.slice(0, -1)) {
    if (size <= MAX_REMEMBERED) return
    size -= answer.text.length
    answers.delete(url)
  }
}

/** Nobody waits for it any more, so whoever comes later does not depend on an answer that may never arrive. */
export function stopSharing(url: string) {
  inFlight.delete(url)
}

/** Whether nothing changed since this address was last asked for. */
export function isUpToDate(url: string) {
  return inFlight.has(url) || answers.get(url)?.version === version
}

/** What was asked less than this ago is not asked again just because another component shows it. */
export const RECENT_MS = 10_000

/** The last answer of an address and when it arrived, unless something changed since it was asked. */
export function knownAnswer(url: string): { body: unknown; at: number } | undefined {
  const answer = answers.get(url)
  return answer?.version === version ? answer : undefined
}

/** What was asked before may be old now: a save, another clinic or a connection that came back. */
export function expireAnswers() {
  version += 1
  inFlight.clear()
}

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

let waiting = 0
let onWaiting: (isWaiting: boolean) => void = () => {}

/** Tells when something that the person is looking at waits for the connection, and when it is back. */
export function watchConnection(listener: (isWaiting: boolean) => void) {
  onWaiting = listener
  return () => {
    onWaiting = () => {}
  }
}

async function untilOnline() {
  waiting += 1
  if (waiting === 1) onWaiting(true)
  await new Promise((resolve) => window.addEventListener('online', resolve, { once: true }))
  waiting -= 1
  if (waiting === 0) onWaiting(false)
}

// ---------------------------------------------------------------------------
// Requests that the screens make on their own
// ---------------------------------------------------------------------------

const READING_METHODS = ['GET', 'HEAD', 'OPTIONS']
const LOGOUT_URL = '/api/auth/convex-logout'
// They use POST, but nothing that a screen shows changes. The active clinic is refreshed by its context.
const NOT_A_CHANGE = /^\/api\/((auth|analytics|ai|export\/(generate|validate)|treatments\/check-conflicts)(\/|$)|clinics$)/

let signedIn = false
let offlineMessage = 'Network error'

/** Only someone who was signed in has a session to renew. */
export function setSignedIn(value: boolean) {
  signedIn = value
}

export function setOfflineMessage(message: string) {
  offlineMessage = message
}

export interface ApiWatcher {
  onChanging: () => void
  onChanged: () => void
  onSignedOut: () => void
  activeClinicId: () => string | undefined
  /** The clinic of this tab. */
  clinicToName: (path: string) => string | undefined
  /** After each POST that worked, with the clinic that it named. */
  onPosted: (path: string, body: unknown, answer: Response, clinicId?: string) => Promise<void> | void
}

/**
 * Watches every request of this tab to /api, also those of screens that call fetch directly:
 *
 * - onChanging and onChanged surround each request that changes data, whether it works or not.
 * - onSignedOut is called when the person signs out from any of the menus, once the server did it. If it
 *   failed, the menu says that the session is still open, which matters on a shared computer.
 * - The session lasts an hour and only the middleware renews it, so a tab that slept for longer gets
 *   a 401. The session is renewed and the request sent again: a 401 means that nothing was done. A
 *   change is not sent again if the clinic is another one by then, because it would be saved there.
 * - The cookie with the active clinic is shared by all the tabs, and another one can change it at any time.
 *   Each request says the clinic of its tab, so nobody saves in one that is not on their screen.
 * - Without connection, the error carries a text that can be shown as it is, except in /api/auth.
 *
 * It also takes care of the requests with which Next.js opens a screen. When one fails, Next.js loads
 * the address again from the start, and without connection that takes the person out of the app.
 */
export function watchApiRequests(watcher: ApiWatcher) {
  const { onChanging, onChanged, onSignedOut, activeClinicId, clinicToName, onPosted } = watcher
  const send = window.fetch.bind(window)
  let renewal: Promise<boolean> | null = null
  const renewSession = () => {
    renewal ??= send(SESSION_URL, { credentials: 'include' })
      .then((response) => response.ok, () => false)
      .finally(() => {
        renewal = null
      })
    return renewal
  }

  const watched: typeof window.fetch = async (input, options) => {
    const path = apiPath(input)
    if (!path) {
      return opensScreen(options) ? whenConnected(() => send(input, options)) : send(input, options)
    }

    const named = clinicToName(path)
    const init = withClinicOfTab(input, options, named)
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const changes = !READING_METHODS.includes(method) && !NOT_A_CHANGE.test(path)
    if (changes) onChanging()
    const clinicId = activeClinicId()
    try {
      let response = await send(input, init)
      const canRenew = signedIn && !path.startsWith('/api/auth') && path !== SESSION_URL && !(input instanceof Request)
      if (response.status === 401 && canRenew && (await renewSession())) {
        if (!changes || activeClinicId() === clinicId) response = await send(input, init)
      }
      if (path === LOGOUT_URL && response.ok) onSignedOut()
      if (method === 'POST' && response.ok) await onPosted(path, init?.body, response, named)
      return response
    } catch (error) {
      // The screens show the message of the error. The one of the browser is always in English.
      // Those of the session word their own, and their library tries again only if it reads the original.
      throw error instanceof TypeError && !path.startsWith('/api/auth') ? new TypeError(offlineMessage) : error
    } finally {
      if (changes) onChanged()
    }
  }
  window.fetch = watched
  return () => {
    if (window.fetch === watched) window.fetch = send
  }
}

function withClinicOfTab(input: RequestInfo | URL, init: RequestInit | undefined, clinicId: string | undefined) {
  if (!clinicId) return init
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  headers.set(TAB_CLINIC_HEADER, clinicId)
  return { ...init, headers }
}

/** A prefetch does not count: nobody is waiting for it. */
function opensScreen(init: RequestInit | undefined) {
  const headers = new Headers(init?.headers)
  return headers.has('RSC') && !headers.has('Next-Router-Prefetch')
}

function apiPath(input: RequestInfo | URL): string | null {
  const url = new URL(input instanceof Request ? input.url : input, window.location.origin)
  return url.origin === window.location.origin && url.pathname.startsWith('/api/') ? url.pathname : null
}
