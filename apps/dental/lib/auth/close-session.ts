/**
 * Ends the session of this browser.
 *
 * The first request is the one of the auth library: it closes the session in Convex and clears its
 * cookies, which outside of localhost only go away with the attributes they were created with. The
 * second one clears the cookies of the app.
 */
export async function closeSession() {
  await fetch('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'auth:signOut', args: {} }),
  }).catch(() => null)
  await fetch('/api/auth/convex-logout', { method: 'POST' })
}
