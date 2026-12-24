/** Takes the page the person wanted along to the next step (register, confirm the email). */
export function withRedirect(href: string, target: string | null | undefined): string {
  const page = safeRedirect(target)
  return page === '/' ? href : `${href}${href.includes('?') ? '&' : '?'}redirectTo=${encodeURIComponent(page)}`
}

/** Page to open after signing in. Only pages of this app: a link could carry the address of another site. */
export function safeRedirect(target: string | null | undefined): string {
  if (!target || !target.startsWith('/')) return '/'
  const url = new URL(target, 'https://app.invalid')
  const stays = url.origin === 'https://app.invalid' && !url.pathname.startsWith('//')
  return stays && !url.pathname.startsWith('/auth') ? url.pathname + url.search + url.hash : '/'
}
