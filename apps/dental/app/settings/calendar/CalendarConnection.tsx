'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Calendar, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { usePermissions } from '@/hooks/use-permissions'

interface Connection {
  calendar_id: string
  connected_email: string | null
}

/**
 * The appointments are not copied to Google Calendar since the data moved to Convex, so nobody can connect
 * an account now. Who connected one before sees that, and can take it out.
 */
export function CalendarConnection() {
  const t = useTranslations('settings.calendar')
  const { can } = usePermissions()
  const [connection, setConnection] = useState<Connection | null>(null)
  const [asking, setAsking] = useState(false)

  const load = useCallback(async () => {
    const response = await fetch('/api/auth/google-calendar').catch(() => null)
    const answer = response?.ok ? await response.json().catch(() => null) : null
    setConnection(answer?.connected ? answer.config : null)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const disconnect = async () => {
    const response = await fetch('/api/auth/google-calendar', { method: 'DELETE' }).catch(() => null)
    setAsking(false)
    if (!response?.ok) {
      toast.error(t('errors.disconnect'))
      return
    }
    toast.success(t('disconnectSuccess'))
    await load()
  }

  if (!connection) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t('cardTitle')}</CardTitle>
        <CardDescription>{t('notCopied')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-x-4 gap-y-1 rounded-lg border p-4 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">{t('connectedAs')}</dt>
          <dd className="break-all font-medium sm:text-right">{connection.connected_email || connection.calendar_id}</dd>
        </dl>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" asChild>
            <Link href="/treatments/calendar">
              <Calendar className="mr-2 h-4 w-4" aria-hidden />
              {t('viewCalendar')}
            </Link>
          </Button>
          {can('settings.edit') && (
            <Button variant="outline" onClick={() => setAsking(true)}>
              <Unlink className="mr-2 h-4 w-4" aria-hidden />
              {t('disconnect')}
            </Button>
          )}
        </div>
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
