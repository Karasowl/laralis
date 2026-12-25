'use client'

import { useTranslations } from 'next-intl'
import { NoteLink } from '@/components/ui/note-link'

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
