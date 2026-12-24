'use client'

import { useState } from 'react'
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

type Status = Treatment['status']

const BADGE_VARIANT = { pending: 'warning', completed: 'success', cancelled: 'destructive' } as const
const STATUSES = ['pending', 'completed', 'cancelled'] as const

interface StatusMenuProps {
  value: Status
  /** Missing when this person may not change it */
  onChange?: (status: Status) => Promise<unknown>
}

/** The menu would take the keyboard to the first state, and one more Enter would save that one */
const takeFocus = (option: HTMLElement | null) => option?.focus({ preventScroll: true })

/** Changes the status from the list, without opening the form */
export function StatusMenu({ value, onChange }: StatusMenuProps) {
  const t = useTranslations('treatments')
  const [isSaving, setIsSaving] = useState(false)

  if (!onChange) {
    return <Badge variant={BADGE_VARIANT[value]} className="whitespace-nowrap">{t(`states.${value}`)}</Badge>
  }

  const change = async (next: string) => {
    if (next === value) return
    setIsSaving(true)
    await onChange(next as Status)
    setIsSaving(false)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="inline-flex min-h-[44px] items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        disabled={isSaving}
        aria-label={`${t('fields.status')}: ${t(`states.${value}`)}`}
      >
        <Badge variant={BADGE_VARIANT[value]} className="cursor-pointer whitespace-nowrap">
          {isSaving && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
          <span>{t(`states.${value}`)}</span>
        </Badge>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={value} onValueChange={change}>
          {STATUSES.map((status) => (
            <DropdownMenuRadioItem
              key={status}
              ref={status === value ? takeFocus : undefined}
              value={status}
              className="min-h-[44px]"
            >
              {t(`states.${status}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
