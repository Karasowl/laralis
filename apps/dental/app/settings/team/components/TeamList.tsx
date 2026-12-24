'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface TeamListProps {
  header: ReactNode
  loading: boolean
  failed: boolean
  onRetry: () => void
  isEmpty: boolean
  empty: ReactNode
  children: ReactNode
}

/** Card of the team screen with its loading, error and empty states. */
export function TeamList({ header, loading, failed, onRetry, isEmpty, empty, children }: TeamListProps) {
  const t = useTranslations('team')
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        {header}
      </CardHeader>
      <CardContent className="p-2 pt-0 sm:p-6 sm:pt-0">
        {loading ? (
          <div className="space-y-4 p-2">
            {[1, 2, 3].map((row) => (
              <div key={row} className="flex items-center gap-4">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="flex-1">
                  <Skeleton className="mb-2 h-4 w-32" />
                  <Skeleton className="h-3 w-48 max-w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : failed ? (
          <div className="space-y-4 py-8 text-center">
            <p>{t('errors.LOAD')}</p>
            <Button variant="outline" onClick={onRetry}>
              {t('common.retry')}
            </Button>
          </div>
        ) : isEmpty ? (
          <div className="px-2 py-8 text-center text-muted-foreground">{empty}</div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  )
}
