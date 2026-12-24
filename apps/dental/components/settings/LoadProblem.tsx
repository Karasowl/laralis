'use client'

import { useTranslations } from 'next-intl'
import { Lock, RefreshCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

interface LoadProblemProps {
  /** Answer of the server, if there was one. */
  status?: number
  message: string
  onRetry: () => void
}

/** What is shown in the place of something that did not load. Trying again does not give a permission. */
export function LoadProblem({ status, message, onRetry }: LoadProblemProps) {
  const t = useTranslations('settings.loadProblem')
  const forbidden = status === 403
  return (
    <Card className="flex flex-col items-center gap-4 p-8 text-center">
      {forbidden && <Lock className="h-8 w-8 text-muted-foreground" aria-hidden />}
      <p role="alert">{forbidden ? t('forbidden') : message}</p>
      {!forbidden && (
        <Button variant="outline" onClick={onRetry}>
          <RefreshCcw className="mr-2 h-4 w-4" aria-hidden />
          {t('retry')}
        </Button>
      )}
    </Card>
  )
}
