import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authErrorKey } from '@/components/auth/auth-errors'
import {
  ApiError,
  expireAnswers,
  getJson,
  getJsonNow,
  knownAnswer,
  requestErrorMessage,
  sendJson,
  setOfflineMessage,
  setSignedIn,
  watchApiRequests,
  watchConnection,
} from './browser'

const fetchMock = vi.fn()
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
let address = 0
/** Each test asks for its own address, because what was loaded stays in memory. */
const newUrl = () => `/api/patients?test=${++address}`

/** Answers in the order that the test decides. */
function deferred() {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

beforeEach(() => {
  vi.useFakeTimers()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('getJson', () => {
  it('sends equal requests once while the first one travels', async () => {
    const url = newUrl()
    fetchMock.mockResolvedValue(json({ data: [1] }))

    const [first, second] = await Promise.all([getJson(url), getJson(url)])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(second).toBe(first)
  })

  it('delivers together what arrives together, without waiting for a slow one', async () => {
    const [first, second, slow] = [deferred(), deferred(), deferred()]
    const requests = [first, second, slow]
    fetchMock.mockImplementation(() => requests.shift()!.promise)
    const delivered: string[] = []
    for (const name of ['first', 'second', 'slow']) void getJson(newUrl()).then(() => delivered.push(name))

    first.resolve(json(1))
    await vi.advanceTimersByTimeAsync(20)
    second.resolve(json(2))
    await vi.advanceTimersByTimeAsync(20)
    expect(delivered).toEqual([])
    await vi.advanceTimersByTimeAsync(20)
    expect(delivered).toEqual(['first', 'second'])

    // The last one has nobody to wait for.
    slow.resolve(json(3))
    await vi.advanceTimersByTimeAsync(0)
    expect(delivered).toEqual(['first', 'second', 'slow'])
  })

  it('returns the same object while the content does not change', async () => {
    const url = newUrl()
    fetchMock.mockImplementation(async () => json({ data: [1] }))
    const first = await getJson(url)
    expect(await getJson(url)).toBe(first)

    fetchMock.mockImplementation(async () => json({ data: [1, 2] }))
    expect(await getJson(url)).toEqual({ data: [1, 2] })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('forgets the oldest answers when they take too much memory', async () => {
    const [old, big, recent] = [newUrl(), newUrl(), newUrl()]
    fetchMock.mockImplementation(async (url: string) => json(url === big ? 'x'.repeat(20_000_000) : { url }))
    await getJson(old)
    await getJson(big)
    expect(knownAnswer(old)).toBeUndefined()
    expect(knownAnswer(big)).toBeDefined()

    await getJson(recent)
    expect(knownAnswer(big)).toBeUndefined()
    expect(knownAnswer(recent)?.body).toEqual({ url: recent })
  })

  it.each([
    ['the server fails', () => json({ error: 'Internal server error' }, 500), 500],
    ['the hosting answers an error page', () => new Response('<html>502</html>', { status: 502 }), 502],
    ['the connection breaks', () => Promise.reject(new TypeError('Failed to fetch')), 0],
  ])('says at once that %s', async (_reason, answer, status) => {
    fetchMock.mockImplementation(async () => answer())
    await expect(getJson(newUrl())).rejects.toMatchObject({ status, passing: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('knows that a clear no will not pass', async () => {
    fetchMock.mockResolvedValue(json({ error: 'Forbidden' }, 403))

    await expect(getJson(newUrl())).rejects.toMatchObject({ status: 403, passing: false, message: 'Forbidden' })
  })

  it('waits for the connection and goes on by itself when it is back', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const waiting = vi.fn()
    const stop = watchConnection(waiting)
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(json({ ok: true }))

    const answer = getJson(newUrl())
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(waiting.mock.calls).toEqual([[true]])

    online.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))
    await expect(answer).resolves.toEqual({ ok: true })
    expect(waiting.mock.calls).toEqual([[true], [false]])
    stop()
  })

  it('does not make who is saving wait for the connection', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(getJsonNow(newUrl())).rejects.toMatchObject({ status: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('asks again when something was saved while the answer travelled', async () => {
    const url = newUrl()
    const early = deferred()
    fetchMock.mockReturnValueOnce(early.promise).mockResolvedValueOnce(json({ data: ['old', 'new'] }))

    const answer = getJson(url)
    expireAnswers()
    early.resolve(json({ data: ['old'] }))

    await expect(answer).resolves.toEqual({ data: ['old', 'new'] })
  })
})

describe('sendJson', () => {
  it('never repeats a change on its own', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(sendJson('/api/patients', { body: { first_name: 'Ana' } })).rejects.toMatchObject({ status: 0 })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('accepts an answer without content', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    await expect(sendJson('/api/patients/1', { method: 'DELETE' })).resolves.toBeNull()
  })
})

describe('requestErrorMessage', () => {
  const t = (key: string, values?: Record<string, unknown>) => (values?.name ? `${key}:${values.name}` : key)

  it.each([
    [new ApiError(0), 'connection.offline'],
    [new ApiError(401, { error: 'Unauthorized' }), 'connection.signedOut'],
    [new ApiError(403, { error: 'Forbidden' }), 'connection.forbidden'],
    [new ApiError(500, { error: 'Internal server error' }), 'connection.server'],
    [new ApiError(404), 'connection.server'],
    [new ApiError(400, { error: 'Invalid payload', message: 'Name is required' }), 'Name is required'],
    [
      new ApiError(409, { error: 'DUPLICATE_PATIENT_NAME', data: { name: 'Ana Ruiz' } }),
      'patients.errors.duplicate_name_detail:Ana Ruiz',
    ],
  ])('explains %s', (error, message) => {
    expect(requestErrorMessage(error, t)).toBe(message)
  })
})

describe('watchApiRequests', () => {
  const onChanging = vi.fn()
  const onChanged = vi.fn()
  const onSignedOut = vi.fn()
  const onPosted = vi.fn()
  let clinicId: string
  let named: string | undefined
  let stop: () => void

  beforeEach(() => {
    onChanging.mockReset()
    onChanged.mockReset()
    onSignedOut.mockReset()
    onPosted.mockReset()
    clinicId = 'north'
    named = undefined
    stop = watchApiRequests({
      onChanging,
      onChanged,
      onSignedOut,
      activeClinicId: () => clinicId,
      clinicToName: (path) => (path === '/api/permissions/session' ? undefined : named),
      onPosted,
    })
  })

  afterEach(() => {
    stop()
    setSignedIn(false)
  })

  it('notices the changes of any screen, also the ones that fail', async () => {
    fetchMock.mockResolvedValueOnce(json({ id: '1' }, 201)).mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await fetch('/api/treatments', { method: 'POST', body: '{}' })
    expect(onChanged).toHaveBeenCalledTimes(1)
    await fetch('/api/treatments/1', { method: 'DELETE' }).catch(() => null)
    expect(onChanging).toHaveBeenCalledTimes(2)
    expect(onChanged).toHaveBeenCalledTimes(2)
  })

  it('ignores what changes nothing on screen', async () => {
    fetchMock.mockImplementation(async () => json({}))

    await fetch('/api/patients')
    await fetch('/api/treatments/check-conflicts', { method: 'POST' })
    await fetch('/api/ai/query', { method: 'POST' })
    await fetch('/api/auth', { method: 'POST' })
    await fetch('https://example.test/api/patients', { method: 'POST' })

    expect(onChanging).not.toHaveBeenCalled()
  })

  it('renews a session that expired while the tab slept and repeats the request', async () => {
    setSignedIn(true)
    fetchMock
      .mockResolvedValueOnce(json({ error: 'Unauthorized' }, 401))
      .mockResolvedValueOnce(json({ user: { id: 'u' } }))
      .mockResolvedValueOnce(json({ id: '1' }, 201))

    const response = await fetch('/api/patients', { method: 'POST', body: '{"first_name":"Ana"}' })

    expect(response.status).toBe(201)
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/patients',
      '/api/permissions/session',
      '/api/patients',
    ])
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: 'POST', body: '{"first_name":"Ana"}' })
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('does not save in another clinic what was waiting for the session', async () => {
    setSignedIn(true)
    const expired = json({ error: 'Unauthorized' }, 401)
    fetchMock.mockImplementation(async (url: string) => {
      if (url !== '/api/permissions/session') return expired.clone()
      clinicId = 'south'
      return json({ user: { id: 'u' } })
    })

    expect((await fetch('/api/fixed-costs', { method: 'POST', body: '{}' })).status).toBe(401)
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/fixed-costs', '/api/permissions/session'])
  })

  it('says which clinic each request is for', async () => {
    setSignedIn(true)
    fetchMock.mockImplementation(async (url: string) => json({}, url === '/api/expenses' ? 401 : 200))
    const sent = () => fetchMock.mock.calls.map(([url, init]) => [url, new Headers(init?.headers).get('x-clinic-id')])

    await fetch('/api/patients')
    named = 'north'
    await fetch('/api/patients')
    await fetch('/api/expenses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    await fetch('https://example.test/api/patients')

    expect(sent()).toEqual([
      ['/api/patients', null],
      ['/api/patients', 'north'],
      ['/api/expenses', 'north'],
      ['/api/permissions/session', null],
      ['/api/expenses', 'north'],
      ['https://example.test/api/patients', null],
    ])
    expect(new Headers(fetchMock.mock.calls[2][1].headers).get('Content-Type')).toBe('application/json')
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: 'POST', body: '{}' })
  })

  it('tells what was done here before the screen goes on, also when the session had to be renewed', async () => {
    setSignedIn(true)
    named = 'north'
    const order: string[] = []
    onPosted.mockImplementation(async (path: string, body: unknown, answer: Response, clinic?: string) => {
      await Promise.resolve()
      order.push([path, body, answer.status, clinic].join(' '))
    })
    for (const status of [401, 200, 200, 403, 200]) fetchMock.mockResolvedValueOnce(json({}, status))

    await fetch('/api/clinics', { method: 'POST', body: '{"clinicId":"south"}' }).then(() => order.push('the screen'))
    await fetch('/api/clinics', { method: 'POST', body: '{"clinicId":"west"}' })
    await fetch('/api/clinics')
    expect(order).toEqual(['/api/clinics {"clinicId":"south"} 200 north', 'the screen'])
  })

  it('renews once for all the requests that found the session expired', async () => {
    setSignedIn(true)
    const renewed = deferred()
    const expired = new Set(['/api/patients', '/api/services'])
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/api/permissions/session') return renewed.promise
      return expired.delete(url) ? json({}, 401) : json({ url })
    })

    const both = Promise.all([fetch('/api/patients'), fetch('/api/services')])
    await vi.advanceTimersByTimeAsync(0)
    renewed.resolve(json({}))

    expect((await both).map((response) => response.status)).toEqual([200, 200])
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/permissions/session')).toHaveLength(1)
  })

  it('answers 401 when the session is over or there was none', async () => {
    fetchMock.mockImplementation(async () => json({ error: 'Unauthorized' }, 401))

    expect((await fetch('/api/patients')).status).toBe(401)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    setSignedIn(true)
    expect((await fetch('/api/patients')).status).toBe(401)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('explains a lost connection in the language of the app', async () => {
    setOfflineMessage('Sin conexión')
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(fetch('/api/patients')).rejects.toThrow('Sin conexión')

    const cancelled = new DOMException('Aborted', 'AbortError')
    fetchMock.mockRejectedValue(cancelled)
    await expect(fetch('/api/patients')).rejects.toBe(cancelled)
  })

  it('leaves the error of the browser to the sign in, which recognizes it and tries again', async () => {
    setOfflineMessage('Sin conexión')
    const lost = new TypeError('Failed to fetch')
    fetchMock.mockRejectedValue(lost)

    await expect(fetch('/api/auth', { method: 'POST' })).rejects.toBe(lost)
    await expect(fetch('/api/auth/convex-logout', { method: 'POST' })).rejects.toBe(lost)
    expect(authErrorKey('verify', lost)).toBe('errors.networkError')
  })

  it('waits for the connection to open a screen, instead of leaving the app', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(new Response('screen'))

    const screen = fetch('/expenses?_rsc=1', { headers: { RSC: '1' } })
    await vi.advanceTimersByTimeAsync(20_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    online.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))
    expect(await (await screen).text()).toBe('screen')
  })

  it('does not wait for the screens that Next.js prepares in advance', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const prefetch = fetch('/expenses?_rsc=1', { headers: { RSC: '1', 'Next-Router-Prefetch': '1' } })
    await expect(prefetch).rejects.toThrow('Failed to fetch')
  })

  it('notices that the person signed out', async () => {
    fetchMock.mockResolvedValue(json({ ok: true }))
    await fetch('/api/auth/convex-logout', { method: 'POST' })
    expect(onSignedOut).toHaveBeenCalledTimes(1)
    expect(onChanged).not.toHaveBeenCalled()
  })

  it.each([
    ['did not arrive', async () => { throw new TypeError('Failed to fetch') }],
    ['failed', async () => json({ error: 'Internal' }, 500)],
  ])('does not take the session as closed when the sign out %s', async (_what, answer) => {
    fetchMock.mockImplementation(answer)
    await fetch('/api/auth/convex-logout', { method: 'POST' }).catch(() => null)
    expect(onSignedOut).not.toHaveBeenCalled()
  })
})
