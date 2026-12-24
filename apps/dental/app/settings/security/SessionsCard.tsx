'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function SessionsCard() {
  const t = useTranslations('settings.security.sessions')
  const [asking, setAsking] = useState(false)

  const closeOthers = async () => {
    const response = await fetch('/api/account/sessions', { method: 'DELETE' }).catch(() => null)
    if (!response?.ok) toast.error(t('failed'))
    else if ((await response.json()).allClosed) toast.success(t('closed'))
    else toast.warning(t('closedSome'))
    setAsking(false)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" onClick={() => setAsking(true)} className="h-auto min-h-11 whitespace-normal py-2">
          {t('close')}
        </Button>
      </CardContent>
      <DangerConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('confirmTitle')}
        confirmText={t('confirm')}
        onConfirm={closeOthers}
      >
        <p>{t('confirmText')}</p>
      </DangerConfirmDialog>
    </Card>
  )
}
