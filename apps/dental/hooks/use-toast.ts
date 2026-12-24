import { useCallback, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { toast as show } from 'sonner'
import { isUnderPath } from '@/lib/utils'

interface Toast {
  title?: ReactNode
  description?: ReactNode
  variant?: 'default' | 'destructive' | null
  className?: string
}

/**
 * Pages without a clinic yet. What loads on its own around them, such as the assistant, cannot answer
 * and that is not an error of the person who is signing in.
 */
const WITHOUT_CLINIC = ['/auth', '/book', '/invite', '/onboarding', '/privacy', '/terms']

const isWithoutClinic = () =>
  typeof window !== 'undefined' && isUnderPath(window.location.pathname, WITHOUT_CLINIC)

/**
 * The shared data hook also reports what it loads on its own. For somebody without a clinic yet, or with a
 * limited role, the server refuses part of it on every page. The page already hides it: there is nothing to fix.
 */
const REFUSED = /^(clinic access denied|no clinic|access denied|unauthorized|forbidden|you do not have permission|missing permission)/i

/** What the server or the browser say to a programmer. */
const TECHNICAL = /^(internal server error|failed to fetch|load failed|networkerror|api error|unknown error|http \d|signal is aborted|the (user aborted|operation was aborted))/i

const asText = (node: ReactNode) => (typeof node === 'string' || typeof node === 'number' ? String(node) : '')

const isVague = (title: ReactNode) => asText(title) === 'Error'

/** Sends the message to the same place as the rest of the app. Before, these messages were never on screen. */
function showToast({ title, description, variant, className }: Toast, couldNotLoad: string) {
  const failed = variant === 'destructive'
  const refusedOnItsOwn = isVague(title) && REFUSED.test(asText(description))
  if (failed && (refusedOnItsOwn || isWithoutClinic())) return { id: '', dismiss: () => {} }

  let details = description
  if (failed && TECHNICAL.test(asText(description))) {
    console.error('[toast]', asText(title), asText(description))
    // "Error" alone says nothing. A title such as "the backups could not be loaded" is enough by itself
    details = isVague(title) ? couldNotLoad : undefined
  }

  // The same message twice, for example from two boxes that failed to load, is one message
  const text = `${asText(title)}|${asText(details)}`
  const options = { description: details, ...(text === '|' ? {} : { id: text }) }
  const id = failed
    ? show.error(title, options)
    : className?.includes('yellow')
      ? show.warning(title, options)
      : show.success(title, options)

  return { id: String(id), dismiss: () => { show.dismiss(id) } }
}

const dismiss = (id?: string) => { show.dismiss(id) }

export function useToast() {
  const t = useTranslations('common')
  const toast = useCallback((message: Toast) => showToast(message, t('couldNotLoad')), [t])
  return { toast, dismiss }
}
