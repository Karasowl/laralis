'use client'

import Link from 'next/link'
import { useWorkspace } from '@/contexts/workspace-context'
import { storedClinicId, tabClinicId } from '@/contexts/active-clinic'
import { cn } from '@/lib/utils'
import { useEffect, useState } from 'react'
import { ClinicSwitcher } from './ClinicSwitcher'

interface ContextIndicatorProps {
  className?: string;
  /** Narrow phones only have room for the clinic. */
  compact?: boolean;
}

export function ContextIndicator({ className, compact = false }: ContextIndicatorProps) {
  const { workspace, currentClinic } = useWorkspace()
  const [fallback, setFallback] = useState<{ ws?: string; clinic?: string }>({})

  useEffect(() => {
    if (workspace?.name && currentClinic?.name) return
    // The names are those of the tab in use, and this one can be in another clinic
    const ownClinicId = tabClinicId()
    if (ownClinicId && ownClinicId !== storedClinicId()) return
    try {
      const ws = localStorage.getItem('selectedWorkspaceName') || undefined
      const clinic = localStorage.getItem('selectedClinicName') || undefined
      setFallback({ ws, clinic })
    } catch {}
  }, [workspace?.name, currentClinic?.name])

  useEffect(() => {
    try {
      if (workspace?.name) {
        localStorage.setItem('selectedWorkspaceName', workspace.name)
      }
      if (currentClinic?.name) {
        localStorage.setItem('selectedClinicName', currentClinic.name)
      }
    } catch {}
  }, [workspace?.name, currentClinic?.name])

  const workspaceName = workspace?.name || fallback.ws || '-'
  const pill = (
    <span
      data-testid="current-workspace-name"
      data-cy="current-workspace"
      className={cn(
        'block max-w-[14rem] truncate rounded-full border bg-muted/60 px-2 py-0.5 text-xs text-foreground/80',
        !compact && 'hover:bg-muted',
      )}
      title={workspaceName}
    >
      {workspaceName}
    </span>
  )

  return (
    <div className={cn('flex min-w-0 items-center gap-2', className)}>
      {compact ? (
        <div className="hidden min-w-0 sm:block">{pill}</div>
      ) : (
        <Link href="/settings/workspaces#workspaces-section" className="min-w-0 no-underline">{pill}</Link>
      )}
      <ClinicSwitcher name={currentClinic?.name || fallback.clinic || '-'} compact={compact} />
    </div>
  )
}
