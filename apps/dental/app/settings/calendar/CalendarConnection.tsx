'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Calendar, CheckCircle, ExternalLink, Loader2, Unlink, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { usePermissions } from '@/hooks/use-permissions'

interface CalendarStatus {
  connected: boolean
  config: { calendar_id: string; connected_email: string | null } | null
}

// What the page where Google asks for permission can answer when it sends the person back.
const RETURN_ERRORS = ['denied', 'expired', 'not_allowed', 'no_calendars', 'failed']

export function CalendarConnection() {
  const t = useTranslations('settings.calendar')
  const { can } = usePermissions()
  const [status, setStatus] = useState<CalendarStatus | 'failed' | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [asking, setAsking] = useState(false)
  const mayEdit = can('settings.edit')

  const load = useCallback(async () => {
    setStatus(null)
    const response = await fetch('/api/auth/google-calendar').catch(() => null)
    setStatus(response?.ok ? await response.json() : 'failed')
  }, [])

  useEffect(() => {
    void load()
    const answer = new URLSearchParams(window.location.search)
    const error = answer.get('error')
    if (error) toast.error(t(`errors.${RETURN_ERRORS.includes(error) ? error : 'failed'}`))
    else if (answer.get('success')) toast.success(t('connectionSuccess'))
    if (error || answer.get('success')) window.history.replaceState(null, '', window.location.pathname)
  }, [load, t])

  const connect = async () => {
    setConnecting(true)
    const response = await fetch('/api/auth/google-calendar?action=connect').catch(() => null)
    const answer = await response?.json().catch(() => null)
    if (answer?.authUrl) {
      window.location.href = answer.authUrl
      return
    }
    toast.error(t(answer?.code === 'NOT_CONFIGURED' ? 'errors.notConfigured' : 'errors.failed'))
    setConnecting(false)
  }

  const disconnect = async () => {
    const response = await fetch('/api/auth/google-calendar', { method: 'DELETE' }).catch(() => null)
    if (response?.ok) toast.success(t('disconnectSuccess'))
    else toast.error(t('errors.disconnect'))
    setAsking(false)
    await load()
  }

  const connection = status && status !== 'failed' && status.connected ? status.config : null

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-muted p-2">
              <Calendar className="h-5 w-5 text-primary" aria-hidden />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-lg">{t('cardTitle')}</CardTitle>
              <CardDescription>{t('connectDescription')}</CardDescription>
            </div>
          </div>
          {status && status !== 'failed' && (
            <Badge variant={connection ? 'default' : 'secondary'} className="shrink-0 gap-1 self-start">
              {connection ? <CheckCircle className="h-3 w-3" aria-hidden /> : <XCircle className="h-3 w-3" aria-hidden />}
              {t(connection ? 'connected' : 'disconnected')}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!status && <Skeleton className="h-24 w-full" />}
        {status === 'failed' && (
          <div className="space-y-3 text-sm">
            <p role="alert">{t('errors.load')}</p>
            <Button variant="outline" onClick={load}>
              {t('retry')}
            </Button>
          </div>
        )}
        {connection && (
          <>
            <dl className="grid gap-x-4 gap-y-1 rounded-lg border p-4 text-sm sm:grid-cols-[auto_1fr] sm:gap-y-3">
              <dt className="text-muted-foreground">{t('connectedAs')}</dt>
              <dd className="break-all font-medium sm:text-right">{connection.connected_email || '-'}</dd>
              <dt className="text-muted-foreground">{t('calendarId')}</dt>
              <dd className="break-all font-medium sm:text-right">{connection.calendar_id}</dd>
            </dl>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" asChild>
                <Link href="/treatments/calendar">
                  <Calendar className="mr-2 h-4 w-4" aria-hidden />
                  {t('viewCalendar')}
                </Link>
              </Button>
              {mayEdit && (
                <Button variant="outline" onClick={() => setAsking(true)}>
                  <Unlink className="mr-2 h-4 w-4" aria-hidden />
                  {t('disconnect')}
                </Button>
              )}
            </div>
          </>
        )}
        {status && status !== 'failed' && !connection && mayEdit && (
          <Button onClick={connect} disabled={connecting}>
            {connecting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <ExternalLink className="mr-2 h-4 w-4" aria-hidden />
            )}
            {t('connect')}
          </Button>
        )}
      </CardContent>

      <DangerConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('disconnectTitle')}
        confirmText={t('disconnect')}
        onConfirm={disconnect}
      >
        <p>{t('disconnectWarning')}</p>
      </DangerConfirmDialog>
    </Card>
  )
}
