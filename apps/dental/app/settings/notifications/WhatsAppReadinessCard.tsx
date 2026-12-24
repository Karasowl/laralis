'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, CheckCircle2, Loader2, MessageSquare, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

type CheckStatus = 'pass' | 'fail' | 'manual'

interface Readiness {
  ready: boolean
  webhookUrl: string
  checks: Array<{ id: string; status: CheckStatus }>
}

const LOOK = {
  pass: { icon: CheckCircle2, color: 'text-emerald-600', badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
  fail: { icon: XCircle, color: 'text-destructive', badge: 'bg-destructive/10 text-destructive' },
  manual: { icon: AlertTriangle, color: 'text-amber-600', badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' },
}

interface WhatsAppReadinessCardProps {
  /** Changes every time the settings are saved, to check again. */
  version: number
  canTest: boolean
  hasChanges: boolean
}

/** What is missing to send WhatsApp messages, and a real message to prove it. */
export function WhatsAppReadinessCard({ version, canTest, hasChanges }: WhatsAppReadinessCardProps) {
  const t = useTranslations('settings.notifications')
  const [readiness, setReadiness] = useState<Readiness | 'failed' | null>(null)
  const [phone, setPhone] = useState('')
  const [testing, setTesting] = useState(false)

  const load = useCallback(async () => {
    setReadiness(null)
    const response = await fetch('/api/settings/notifications/whatsapp-readiness').catch(() => null)
    setReadiness(response?.ok ? await response.json() : 'failed')
  }, [])

  useEffect(() => {
    void load()
  }, [load, version])

  const sendTest = async () => {
    setTesting(true)
    const response = await fetch('/api/settings/notifications/test-whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: phone || undefined }),
    }).catch(() => null)
    if (response?.ok) toast.success(t('testWhatsappSent'))
    else toast.error(t('testWhatsappError'))
    setTesting(false)
  }

  return (
    <Card data-testid="whatsapp-readiness-card">
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-green-500/10 p-2">
            <MessageSquare className="h-5 w-5 text-green-500" aria-hidden />
          </div>
          <div className="min-w-0">
            <CardTitle>{t('whatsappReadiness')}</CardTitle>
            <CardDescription>{t('whatsappReadinessDescription')}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {!readiness && <Skeleton className="h-64 w-full" />}
        {readiness === 'failed' && <p role="alert">{t('readinessFailed')}</p>}
        {readiness && readiness !== 'failed' && (
          <>
            <p
              data-testid="whatsapp-readiness-summary"
              className={cn('w-fit rounded-full px-3 py-1 text-xs font-medium', LOOK[readiness.ready ? 'pass' : 'fail'].badge)}
            >
              {t(readiness.ready ? 'whatsappReady' : 'whatsappNotReady')}
            </p>
            <ul className="space-y-2">
              {readiness.checks.map(({ id, status }) => {
                const { icon: Icon, color, badge } = LOOK[status]
                return (
                  <li
                    key={id}
                    data-testid={`whatsapp-readiness-check-${id}`}
                    className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', color)} aria-hidden />
                      <div>
                        <p className="text-sm font-medium">{t(`readinessChecks.${id}`)}</p>
                        {status !== 'pass' && (
                          <p className="mt-1 text-xs text-muted-foreground">{t(`readinessHelp.${id}.${status}`)}</p>
                        )}
                      </div>
                    </div>
                    <span className={cn('w-fit shrink-0 rounded-full px-2.5 py-1 text-xs font-medium', badge)}>
                      {t(`readinessStatuses.${status}`)}
                    </span>
                  </li>
                )
              })}
            </ul>
            <div className="space-y-2">
              <Label htmlFor="whatsapp-webhook-url">{t('whatsappWebhookUrl')}</Label>
              <Input
                id="whatsapp-webhook-url"
                data-testid="whatsapp-webhook-url"
                value={readiness.webhookUrl}
                readOnly
                onFocus={(event) => event.target.select()}
              />
            </div>
          </>
        )}
        <Button type="button" variant="outline" onClick={load} disabled={!readiness}>
          {!readiness && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          <span>{t('refreshReadiness')}</span>
        </Button>

        <fieldset
          disabled={!canTest}
          data-testid="test-whatsapp-card"
          className="min-w-0 space-y-3 border-t pt-6 disabled:opacity-60"
        >
          <Label htmlFor="test-whatsapp-phone">{t('testWhatsappPhone')}</Label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              id="test-whatsapp-phone"
              data-testid="test-whatsapp-phone"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder={t('testWhatsappPhonePlaceholder')}
              className="sm:max-w-xs"
            />
            <Button data-testid="send-test-whatsapp" type="button" onClick={sendTest} disabled={testing || !canTest}>
              {testing && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <span>{t('testWhatsapp')}</span>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t(hasChanges ? 'saveBeforeTest' : 'testWhatsappDescription')}</p>
        </fieldset>
      </CardContent>
    </Card>
  )
}
