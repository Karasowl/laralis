'use client'

import Link from 'next/link'
import { useWorkspace } from '@/contexts/workspace-context'
import { cn } from '@/lib/utils'
import { useEffect, useState } from 'react'

interface ContextIndicatorProps {
  className?: string;
  /** Narrow phones only have room for the clinic. */
  compact?: boolean;
  interactive?: boolean;
}

export function ContextIndicator({ className, compact = false, interactive = true }: ContextIndicatorProps) {
  const { workspace, currentClinic } = useWorkspace()
  const [fallback, setFallback] = useState<{ ws?: string; clinic?: string }>({})

  useEffect(() => {
    if (workspace?.name && currentClinic?.name) return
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

  const pills = [
    {
      id: 'current-workspace',
      name: workspace?.name || fallback.ws || '-',
      href: '/settings/workspaces#workspaces-section',
      className: compact ? 'hidden sm:block' : '',
    },
    {
      id: 'current-clinic',
      name: currentClinic?.name || fallback.clinic || '-',
      href: '/settings/workspaces#clinics-section',
      className: '',
    },
  ]

  return (
    <div className={cn('flex min-w-0 items-center gap-2', className)}>
      {pills.map((pill) => {
        const label = (
          <span
            data-testid={`${pill.id}-name`}
            data-cy={pill.id}
            className={cn(
              'block max-w-[14rem] truncate rounded-full border bg-muted/60 px-2 py-0.5 text-xs text-foreground/80',
              interactive && 'hover:bg-muted',
            )}
            title={pill.name}
          >
            {pill.name}
          </span>
        )
        return interactive ? (
          <Link key={pill.id} href={pill.href} className={cn('min-w-0 no-underline', pill.className)}>
            {label}
          </Link>
        ) : (
          <div key={pill.id} className={cn('min-w-0', pill.className)}>{label}</div>
        )
      })}
    </div>
  )
}
