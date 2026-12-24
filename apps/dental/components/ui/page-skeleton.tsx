'use client'

import { useTranslations } from 'next-intl'
import { Skeleton, SkeletonCard, SkeletonTable } from '@/components/ui/skeleton'

/** What a page shows inside the frame while it loads. */
export function PageSkeleton() {
  const t = useTranslations('common')

  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-7xl space-y-6 p-4 lg:p-8">
      <span className="sr-only">{t('loading')}</span>
      <div className="space-y-3">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((card) => (
          <SkeletonCard key={card} />
        ))}
      </div>
      <SkeletonTable />
    </div>
  )
}
