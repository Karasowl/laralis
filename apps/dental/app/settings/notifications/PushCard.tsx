'use client'

import { useTranslations } from 'next-intl'
import { BellRing, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { usePushNotifications } from '@/hooks/use-push-notifications'

/** Alerts of the browser. They belong to this device and are saved at once, not with the form. */
export function PushCard() {
  const t = useTranslations('settings.notifications')
  const { isSupported, isSubscribed, isLoading, subscribe, unsubscribe } = usePushNotifications()

  const enable = async () => {
    const problem = await subscribe()
    if (problem) toast.error(t(`push_errors.${problem}`))
    else toast.success(t('push_enabled_success'))
  }

  const disable = async () => {
    if (await unsubscribe()) toast.success(t('push_disabled_success'))
    else toast.error(t('push_disable_error'))
  }

  return (
    <Card data-testid="push-notifications-card">
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-blue-500/10 p-2">
            <BellRing className="h-5 w-5 text-blue-500" aria-hidden />
          </div>
          <div className="min-w-0">
            <CardTitle>{t('push_notifications')}</CardTitle>
            <CardDescription>{t('push_notifications_description')}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!isSupported && (
          <p
            data-testid="push-notifications-unsupported"
            className="rounded-lg bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400"
          >
            {t('push_not_supported')}
          </p>
        )}
        {isSupported && !isSubscribed && (
          <div data-testid="push-notifications-enable">
            <Button type="button" onClick={enable} disabled={isLoading} className="w-full sm:w-auto">
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <span>{t('enable_push_notifications')}</span>
            </Button>
          </div>
        )}
        {isSupported && isSubscribed && (
          <div
            data-testid="push-notifications-enabled"
            className="flex flex-col gap-4 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="font-medium text-emerald-700 dark:text-emerald-400">{t('push_enabled')}</p>
            <Button
              type="button"
              data-testid="push-notifications-disable"
              variant="outline"
              onClick={disable}
              disabled={isLoading}
            >
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <span>{t('disable_push_notifications')}</span>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
