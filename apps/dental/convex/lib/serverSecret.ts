/**
 * A Convex query is callable by anyone who knows the deployment URL, and that URL ships to the
 * browser. The functions that only the Next.js server may call ask for the secret both share.
 */
export function assertServerSecret(secret: string) {
  const expected = process.env.CONVEX_AUTH_BRIDGE_SECRET
  if (!expected || secret !== expected) {
    throw new Error('Unauthorized server request')
  }
}
