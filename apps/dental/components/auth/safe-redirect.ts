/** Takes the page the person wanted along to the next step (register, confirm the email). */
export function withRedirect(href: string, target: string | null | undefined): string {
  const page = safeRedirect(target)
  return page === '/' ? href : `${href}${href.includes('?') ? '&' : '?'}redirectTo=${encodeURIComponent(page)}`
}

// Opening them signs the person out, or asks them to sign in again
const NEVER_A_WAY_BACK = ['/auth', '/setup/cancel']

/** Page to open after signing in. Only pages of this app: a link could carry the address of another site. */
export function safeRedirect(target: string | null | undefined): string {
  if (!target || !target.startsWith('/')) return '/'
  const url = new URL(target, 'https://app.invalid')
  const stays = url.origin === 'https://app.invalid' && !url.pathname.startsWith('//')
  const useful = stays && !NEVER_A_WAY_BACK.some((path) => url.pathname.startsWith(path))
  return useful ? url.pathname + url.search + url.hash : '/'
}
