import type { ReactNode } from 'react'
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

const asText = (node: ReactNode) => (typeof node === 'string' || typeof node === 'number' ? String(node) : '')

/** Sends the message to the same place as the rest of the app. Before, these messages were never on screen. */
function toast({ title, description, variant, className }: Toast) {
  const failed = variant === 'destructive'
  if (failed && isWithoutClinic()) return { id: '', dismiss: () => {} }

  // The same message twice, for example from two boxes that failed to load, is one message
  const text = `${asText(title)}|${asText(description)}`
  const options = { description, ...(text === '|' ? {} : { id: text }) }
  const id = failed
    ? show.error(title, options)
    : className?.includes('yellow')
      ? show.warning(title, options)
      : show.success(title, options)

  return { id: String(id), dismiss: () => { show.dismiss(id) } }
}

const dismiss = (id?: string) => { show.dismiss(id) }

function useToast() {
  return { toast, dismiss }
}

export { useToast, toast }
