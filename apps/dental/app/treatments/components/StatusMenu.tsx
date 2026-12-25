'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Treatment } from '@/hooks/use-treatments'
import { getShownStatus } from '../treatment-status'
import { findRowMenus, keepCursor } from './window-helpers'

type Status = Treatment['status']

const BADGE_VARIANT = { pending: 'warning', completed: 'success', cancelled: 'destructive' } as const
const STATUSES = ['pending', 'completed', 'cancelled'] as const

interface StatusMenuProps {
  value: Status
  /** An appointment whose day already passed. "Pending" would read as if it were still to come */
  isUnclosed?: boolean
  /** Missing when this person may not change it */
  onChange?: (status: Status) => Promise<unknown>
}

/** Changes the status from the list, without opening the form */
export function StatusMenu({ value: savedStatus, isUnclosed = false, onChange }: StatusMenuProps) {
  const t = useTranslations('treatments')
  const value = getShownStatus(savedStatus)
  const label = t(`states.${isUnclosed ? 'unclosed' : value}`)
  const trigger = useRef<HTMLButtonElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  if (!onChange) {
    return <Badge variant={BADGE_VARIANT[value]} className="whitespace-nowrap">{label}</Badge>
  }

  const change = async (next: string) => {
    if (next === value) return
    // With a filter on, the change may take this row out of the list
    keepCursor([trigger.current, ...findRowMenus(trigger.current)])
    setIsSaving(true)
    await onChange(next as Status)
    setIsSaving(false)
  }

  return (
    <DropdownMenu open={isOpen} onOpenChange={(open) => setIsOpen(open && !isSaving)}>
      {/* Not disabled while it saves: it would let the cursor go */}
      <DropdownMenuTrigger
        ref={trigger}
        className="inline-flex min-h-[44px] items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-disabled={isSaving}
        aria-label={`${t('fields.status')}: ${label}`}
      >
        <Badge variant={BADGE_VARIANT[value]} className="cursor-pointer whitespace-nowrap">
          {isSaving && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
          <span>{label}</span>
        </Badge>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <StatusOptions value={value} onChange={change} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function StatusOptions({ value, onChange }: { value: Status; onChange: (status: string) => void }) {
  const t = useTranslations('treatments')
  const current = useRef<HTMLDivElement>(null)
  // The menu would take the keyboard to the first state, and one more Enter would save that one.
  // Only as it opens, or the arrows could not leave it
  useLayoutEffect(() => current.current?.focus({ preventScroll: true }), [])

  return (
    <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
      {STATUSES.map((status) => (
        <DropdownMenuRadioItem
          key={status}
          ref={status === value ? current : undefined}
          value={status}
          className="min-h-[44px]"
        >
          {t(`states.${status}`)}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  )
}
