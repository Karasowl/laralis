import { ConvexHttpClient } from 'convex/browser'

let client: ConvexHttpClient | null = null
let clientUrl: string | null = null

export function getConvexHttpClient() {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL

  if (!convexUrl) {
    throw new Error('NEXT_PUBLIC_CONVEX_URL is required to use Convex server queries')
  }

  if (!client || clientUrl !== convexUrl) {
    client = new ConvexHttpClient(convexUrl, {
      fetch: noStoreFetch,
      logger: false,
    })
    clientUrl = convexUrl
  }

  return client
}

/** A client that speaks as the signed-in user. Never shared: the token belongs to one request. */
export function createSignedInConvexClient(token: string) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL
  if (!convexUrl) return null
  const signedIn = new ConvexHttpClient(convexUrl, { fetch: noStoreFetch, logger: false })
  signedIn.setAuth(token)
  return signedIn
}

/**
 * The shared Next.js <-> Convex server secret. Server-only: the variable has no
 * NEXT_PUBLIC_ prefix, so it never reaches the browser bundle. Reads use it too
 * (not just writes) since the mirror queries became secret-gated, hence the name.
 */
export function getConvexBridgeSecret() {
  const secret = process.env.CONVEX_AUTH_BRIDGE_SECRET
  if (!secret) throw new Error('CONVEX_AUTH_BRIDGE_SECRET is required')
  return secret
}

function noStoreFetch(input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) {
  return fetch(input, {
    ...init,
    cache: 'no-store',
    headers: {
      ...headersToObject(init?.headers),
      'cache-control': 'no-cache',
    },
  } as RequestInit)
}

function headersToObject(headers: HeadersInit | undefined) {
  if (!headers) return {}
  if (headers instanceof Headers) return Object.fromEntries(headers.entries())
  if (Array.isArray(headers)) return Object.fromEntries(headers)
  return headers
}
