'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface LoadFailedLineProps {
  /** What could not be loaded, already translated */
  title: string
  onRetry: () => void
  className?: string
}

/** LoadFailed for a part of a window, where there is little room. */
export function LoadFailedLine({ title, onRetry, className }: LoadFailedLineProps) {
  const t = useTranslations('common')
  return (
    <div role="alert" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 text-sm', className)}>
      <span className="text-red-700 dark:text-red-300">{title}</span>
      <Button type="button" variant="outline" className="h-11" onClick={onRetry}>{t('retry')}</Button>
    </div>
  )
}
