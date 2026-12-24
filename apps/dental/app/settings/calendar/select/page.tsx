'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Check, Loader2 } from 'lucide-react'
import { AppLayout } from '@/components/layouts/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

interface GoogleCalendar {
  id: string
  summary: string
  primary?: boolean
  backgroundColor?: string
}

/** After giving permission in Google, the person chooses which of their calendars to use. */
export default function CalendarSelectPage() {
  const t = useTranslations('settings.calendar')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const [account, setAccount] = useState<{ calendars: GoogleCalendar[]; email: string | null } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState<'load' | 'save' | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    const response = await fetch('/api/auth/google-calendar?action=calendars').catch(() => null)
    if (!response?.ok) {
      setError('load')
      return
    }
    const answer = await response.json()
    setAccount(answer)
    setSelected(answer.calendars.find((calendar: GoogleCalendar) => calendar.primary)?.id ?? null)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const connect = async () => {
    setBusy(true)
    setError(null)
    const response = await fetch('/api/auth/google-calendar/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ calendarId: selected }),
    }).catch(() => null)
    if (response?.ok) {
      router.push('/settings/calendar?success=connected')
      return
    }
    setError('save')
    setBusy(false)
  }

  const cancel = async () => {
    setBusy(true)
    // Without a calendar the permission is of no use, so it is not kept.
    await fetch('/api/auth/google-calendar', { method: 'DELETE' }).catch(() => null)
    router.push('/settings/calendar')
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-2xl space-y-6 p-4 lg:p-8">
        <PageHeader title={t('chooseCalendar')} subtitle={t('selectCalendarDescription')} />
        {account?.email && (
          <p className="break-all text-sm text-muted-foreground">
            {t('connectedAs')} <span className="font-medium text-foreground">{account.email}</span>
          </p>
        )}
        <Card className="space-y-4 p-4 sm:p-6">
          {!account && !error && [1, 2, 3].map((row) => <Skeleton key={row} className="h-16 rounded-lg" />)}
          {account && (
            <div role="radiogroup" aria-label={t('chooseCalendar')} className="space-y-3">
              {account.calendars.map((calendar) => {
                const isSelected = calendar.id === selected
                return (
                  <button
                    key={calendar.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelected(calendar.id)}
                    className={cn(
                      'flex min-h-16 w-full items-center gap-4 rounded-lg border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'
                    )}
                  >
                    <span
                      aria-hidden
                      className="h-8 w-8 shrink-0 rounded-lg bg-primary"
                      style={calendar.backgroundColor ? { backgroundColor: calendar.backgroundColor } : undefined}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 break-words font-medium">
                        {calendar.summary}
                        {calendar.primary && <Badge variant="secondary">{t('primaryCalendar')}</Badge>}
                      </span>
                      <span className="block break-all text-xs text-muted-foreground">{calendar.id}</span>
                    </span>
                    {isSelected && <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden />}
                  </button>
                )
              })}
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {t(error === 'load' ? 'errors.calendars' : 'errors.save')}
            </p>
          )}
          <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-start">
            {error === 'load' ? (
              <Button onClick={load}>{t('retry')}</Button>
            ) : (
              <Button onClick={connect} disabled={!selected || busy}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                <span>{t('connectSelected')}</span>
              </Button>
            )}
            <Button variant="outline" onClick={cancel} disabled={busy}>
              {tCommon('cancel')}
            </Button>
          </div>
        </Card>
      </div>
    </AppLayout>
  )
}
