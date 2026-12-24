'use client'

import { useWorkspace } from '@/contexts/workspace-context'
import type { Clinic as ContextClinic } from '@/contexts/workspace-selection'
import type { Clinic } from '@/lib/types'

/** The active clinic. It is the same one that the header shows, because both come from the context. */
export function useCurrentClinic() {
  const { currentClinic, loading, error } = useWorkspace()
  // The rows come from the database. `Clinic` still asks for an org_id that they no longer have.
  const clinic = currentClinic as (ContextClinic & Clinic) | null

  return { currentClinic: clinic, clinic, clinicId: clinic?.id ?? null, loading, error }
}
