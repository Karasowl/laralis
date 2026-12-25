'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'

/** Link inside a text. It looks like the text and answers to the finger in 44 px. */
export function NoteLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={cn(
        'relative inline-block font-medium text-foreground underline underline-offset-4 after:absolute after:inset-x-0 after:-inset-y-3.5',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
    >
      {children}
    </Link>
  )
}

interface ScenarioNoteProps {
  status: 'noCosts' | 'unreachable'
  /** Without it the person cannot open the services, so nothing sends them there. */
  canSeeServices?: boolean
  className?: string
}

/** Why there is no break-even point to show, and where to fix it. */
export function ScenarioNote({ status, canSeeServices = false, className }: ScenarioNoteProps) {
  const t = useTranslations('equilibrium.sections')

  return (
    <p className={className}>
      {status === 'unreachable' ? (
        <>
          {t('materialsTakeAll')}
          {canSeeServices && <> <NoteLink href="/services">{t('reviewServices')}</NoteLink></>}
        </>
      ) : t.rich('noCosts', { link: (text) => <NoteLink href="/fixed-costs">{text}</NoteLink> })}
    </p>
  )
}
