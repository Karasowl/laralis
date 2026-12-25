'use client'

import { ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { touchArea } from '@/components/ui/touch-area'
import { useWorkspace } from '@/contexts/workspace-context'
import { cn } from '@/lib/utils'
import { useOpenClinic } from './use-open-clinic'

interface ClinicSwitcherProps {
  name: string
  /** A narrow header needs two lines, or two clinics that begin the same would look like the same one. */
  compact: boolean
}

/** The active clinic. Who has more than one touches its name and chooses another. */
export function ClinicSwitcher({ name, compact }: ClinicSwitcherProps) {
  const t = useTranslations('navigation')
  const { currentClinic, workspaces, openableClinics } = useWorkspace()
  const { openClinic, windows } = useOpenClinic()

  const label = (
    <span
      data-testid="current-clinic-name"
      data-cy="current-clinic"
      title={name}
      className={cn('min-w-0', compact ? 'line-clamp-2 break-words text-left leading-tight' : 'truncate')}
    >
      {name}
    </span>
  )
  if (!currentClinic || openableClinics.length < 2) {
    return <span className="flex min-w-0 max-w-[14rem] py-0.5 text-xs text-muted-foreground">{label}</span>
  }

  const groups = workspaces
    .map(({ id, name: title }) => ({ id, title, clinics: openableClinics.filter((clinic) => clinic.workspace_id === id) }))
    .filter(({ clinics }) => clinics.length > 0)
  const hasTitles = groups.length > 1

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t('changeClinic', { name })}
          className={cn(
            touchArea,
            'flex min-w-0 max-w-[16rem] items-center gap-1 rounded-xl border bg-muted/60 px-2 py-0.5 text-xs text-foreground/80',
            'hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted'
          )}
        >
          {label}
          <ChevronDown className="h-3 w-3 shrink-0" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56 max-w-[min(24rem,calc(100vw-1rem))]">
          <DropdownMenuRadioGroup
            value={currentClinic.id}
            onValueChange={(id) => {
              const clinic = openableClinics.find((option) => option.id === id)
              if (clinic) openClinic(clinic)
            }}
          >
            {groups.map(({ id, title, clinics }) => (
              <div key={id} {...(hasTitles && { role: 'group', 'aria-label': title })}>
                {hasTitles && <DropdownMenuLabel className="break-words text-xs text-muted-foreground">{title}</DropdownMenuLabel>}
                {clinics.map((clinic) => (
                  <DropdownMenuRadioItem key={clinic.id} value={clinic.id} className="min-h-9 aria-checked:font-medium">
                    <span className="min-w-0 break-words">{clinic.name}</span>
                  </DropdownMenuRadioItem>
                ))}
              </div>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {windows}
    </>
  )
}
