'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FullPageMessage } from '@/components/ui/full-page-message'

export default function PageError({ error, reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('common.errorPage')

  useEffect(() => {
    console.error('[page-error]', error)
  }, [error])

  return (
    <FullPageMessage
      icon={<AlertTriangle />}
      title={t('title')}
      description={t('description')}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={reset}>{t('retry')}</Button>
          {/* A full load: what broke may still be in memory */}
          <Button variant="outline" onClick={() => window.location.assign('/')}>{t('goHome')}</Button>
        </div>
      }
    />
  )
}
