'use client'

import { CloudOff } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/EmptyState'

interface LoadFailedProps {
  /** What could not be loaded, already translated */
  title: string
  onRetry: () => void
}

/** Takes the place of a list that could not be read, so it does not look empty. */
export function LoadFailed({ title, onRetry }: LoadFailedProps) {
  const t = useTranslations('common')
  return (
    <EmptyState
      role="alert"
      className="rounded-xl border bg-card"
      icon={<CloudOff />}
      title={title}
      description={t('loadFailedHint')}
      action={<Button variant="outline" className="h-11" onClick={onRetry}>{t('retry')}</Button>}
    />
  )
}
