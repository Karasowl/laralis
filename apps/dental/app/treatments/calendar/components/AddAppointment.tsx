'use client'

import { createContext, useContext } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatDay } from '../calendar-dates'

/** Whoever may not add appointments sees the same calendar without the ways to do it */
export const CanAddContext = createContext(true)

interface AddAppointmentProps {
  /** YYYY-MM-DD */
  date: string
  /** HH:MM */
  time?: string
  className?: string
}

function useCreateLink({ date, time }: AddAppointmentProps) {
  const t = useTranslations('treatments.calendar')
  const locale = useLocale()

  return {
    href: `/treatments?${new URLSearchParams({ create: 'true', date, ...(time && { time }) })}`,
    label: time
      ? t('addAt', { time })
      : t('addOn', { date: formatDay(date, locale, { weekday: 'long', day: 'numeric', month: 'long' }) }),
  }
}

/** The free space of the grid. It goes first in its cell, so the appointments stay on top of it */
export function FreeSpace({ className, ...target }: AddAppointmentProps) {
  const { href, label } = useCreateLink(target)
  if (!useContext(CanAddContext)) return null

  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={label}
      className={cn(
        'absolute inset-0 transition-colors hover:bg-muted/50',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        className
      )}
    />
  )
}

/** Says that the free space can be used. A finger has nothing to hover with, so there it always shows */
export function FreeSpaceSign({ className }: { className?: string }) {
  if (!useContext(CanAddContext)) return null

  return (
    <Plus
      aria-hidden
      className={cn(
        'h-4 w-4 opacity-0 transition-opacity group-focus-within:opacity-50 group-hover:opacity-50 [@media(hover:none)]:opacity-50',
        className
      )}
    />
  )
}

export function AddAppointment({ onOpen, ...target }: AddAppointmentProps & { onOpen?: () => void }) {
  const t = useTranslations()
  const { href, label } = useCreateLink(target)
  if (!useContext(CanAddContext)) return null

  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={label}
      onClick={onOpen}
      className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed p-4 text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
    >
      <Plus aria-hidden className="h-4 w-4" />
      {t('settings.calendar.clickToCreate')}
    </Link>
  )
}
