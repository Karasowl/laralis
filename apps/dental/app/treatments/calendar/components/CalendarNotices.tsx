'use client'

import { useTranslations } from 'next-intl'
import { AlertTriangle, CalendarX, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/skeleton'

/** Some appointment of the day overlaps another one. They carry the same red sign */
export function OverlapNotice() {
  const t = useTranslations('treatments.calendar')

  return (
    <p className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
      <AlertTriangle aria-hidden className="h-4 w-4 shrink-0 text-red-500" />
      {t('overlapNotice')}
    </p>
  )
}

export function LoadingRows() {
  return (
    <div className="space-y-3" aria-hidden>
      {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-16 w-full" />)}
    </div>
  )
}

interface LoadFailedProps {
  isRetrying: boolean
  onRetry: () => void
  className?: string
}

export function LoadFailed({ isRetrying, onRetry, className }: LoadFailedProps) {
  const t = useTranslations('treatments')

  return (
    <EmptyState
      role="alert"
      className={className}
      icon={<CalendarX />}
      title={t('loadFailedTitle')}
      description={t('loadFailedDescription')}
      action={
        // Not disabled while it tries: the keyboard would lose its place
        <Button aria-disabled={isRetrying} onClick={() => !isRetrying && onRetry()}>
          {isRetrying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          <span>{t('retry')}</span>
        </Button>
      }
    />
  )
}
