import { useWorkspace } from '@/contexts/workspace-context'

/**
 * The clinic on screen. Every request names it, because opening another clinic in a second
 * tab moves the cookie, and the change of the first one would be saved in the wrong clinic.
 *
 * Until the workspace loads it is the one the browser remembers, which is the one that opens.
 */
export function useClinicId(): string | undefined {
  const { currentClinic } = useWorkspace()
  if (currentClinic) return currentClinic.id
  if (typeof document === 'undefined') return undefined
  return document.cookie.match(/(?:^|; )clinicId=([^;]+)/)?.[1]
}

/** The same address, asking for that clinic */
export function withClinic(path: string, clinicId: string | undefined) {
  if (!clinicId) return path
  return `${path}${path.includes('?') ? '&' : '?'}clinicId=${clinicId}`
}
