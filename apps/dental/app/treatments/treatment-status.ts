import type { Treatment } from '@/hooks/use-treatments'

/** The state on screen. Whatever is neither open nor done did not take place, like a patient who did not show up */
export function getShownStatus(status: string): Treatment['status'] {
  return status === 'pending' || status === 'completed' ? status : 'cancelled'
}
