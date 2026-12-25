'use client'

import { useWorkspace } from '@/contexts/workspace-context'
import { useCurrentClinic } from '@/hooks/use-current-clinic'

/**
 * The clinic in the header of the screen. The cookie may already be the one of another open tab, but
 * right after loading the page it is the same clinic and it arrives earlier.
 */
export function useScreenClinic() {
  const { currentClinic: inHeader } = useWorkspace()
  const { currentClinic: inCookie } = useCurrentClinic()
  return inHeader ?? inCookie
}
