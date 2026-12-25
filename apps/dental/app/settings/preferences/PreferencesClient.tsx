'use client'

import { useCallback, useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import { Loader2, RefreshCcw } from 'lucide-react'
import { toast } from 'sonner'
import { LoadProblem } from '@/components/settings/LoadProblem'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useUnsavedWork } from '@/hooks/use-unsaved-work'
import { cn } from '@/lib/utils'

const LOCALES = ['es', 'en'] as const
const THEMES = ['light', 'dark', 'system'] as const
const CHANNELS = ['email', 'sms', 'push'] as const

interface Preferences {
  locale: (typeof LOCALES)[number]
  timezone: string
  theme: (typeof THEMES)[number]
  notifications: Record<(typeof CHANNELS)[number], boolean>
}

/** All the zones of the browser, and the stored one even when the browser calls it differently. */
function timeZones(current: string) {
  const known = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['America/Mexico_City']
  return known.includes(current) ? known : [current, ...known]
}

export function PreferencesClient() {
  const t = useTranslations('settings.preferences')
  const locale = useLocale() as Preferences['locale']
  const { theme, themes, setTheme } = useTheme()
  const [stored, setStored] = useState<Preferences | null>(null)
  const [state, setState] = useState<Preferences | null>(null)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const hasChanges = JSON.stringify(state) !== JSON.stringify(stored)
  useUnsavedWork(hasChanges)

  const load = useCallback(async () => {
    setFailed(false)
    const response = await fetch('/api/settings/preferences').catch(() => null)
    if (!response?.ok) {
      setFailed(true)
      return
    }
    const { data } = await response.json()
    // The language and the theme are the ones on the screen: both can be changed from the header
    // too, and saving another thing here must not take them back.
    setStored({ ...data, locale })
    setState({ ...data, locale })
  }, [locale])

  useEffect(() => {
    void load()
  }, [load])

  const save = async () => {
    if (!state) return
    setSaving(true)
    const response = await fetch('/api/settings/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...state, theme: theme ?? 'system' }),
    }).catch(() => null)
    setSaving(false)
    if (!response?.ok) {
      toast.error(t('messages.saveFailed'))
      return
    }
    setStored(state)
    toast.success(t('messages.saveSuccess'))
    if (state.locale !== locale) {
      document.cookie = `locale=${state.locale}; path=/; max-age=${60 * 60 * 24 * 365}`
      window.location.reload()
    }
  }

  if (failed) {
    return <LoadProblem message={t('messages.loadFailed')} onRetry={load} />
  }
  if (!state) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-52 w-full rounded-lg" />
        <Skeleton className="h-52 w-full rounded-lg" />
        <Skeleton className="h-80 w-full rounded-lg" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('language.title')}</CardTitle>
          <CardDescription>{t('language.description')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="locale">{t('language.label')}</Label>
            <Select value={state.locale} onValueChange={(value: Preferences['locale']) => setState({ ...state, locale: value })}>
              <SelectTrigger id="locale">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOCALES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`language.options.${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="timezone">{t('timezone.label')}</Label>
            <Select value={state.timezone} onValueChange={(timezone) => setState({ ...state, timezone })}>
              <SelectTrigger id="timezone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-64">
                {timeZones(state.timezone).map((zone) => (
                  <SelectItem key={zone} value={zone}>
                    {zone.replace(/_/g, ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('appearance.title')}</CardTitle>
          <CardDescription>{t('appearance.description')}</CardDescription>
        </CardHeader>
        <CardContent role="radiogroup" aria-label={t('appearance.title')} className="grid gap-4 md:grid-cols-3">
          {/* Following the device is only offered when the app is set up for it (app/layout.tsx). */}
          {THEMES.filter((option) => themes.includes(option)).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={theme === option}
              onClick={() => setTheme(option)}
              className={cn(
                'rounded-lg border p-4 text-left transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                theme === option ? 'border-primary bg-primary/5 shadow-md' : 'border-border hover:bg-muted/50'
              )}
            >
              <span className="block font-semibold">{t(`appearance.options.${option}`)}</span>
              <span className="block text-sm text-muted-foreground">{t(`appearance.descriptions.${option}`)}</span>
            </button>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('notifications.title')}</CardTitle>
          <CardDescription>{t('notifications.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {CHANNELS.map((channel) => (
            <Label
              key={channel}
              htmlFor={`notif-${channel}`}
              className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border p-4"
            >
              <span className="space-y-1">
                <span className="block font-medium">{t(`notifications.channels.${channel}.title`)}</span>
                <span className="block text-sm font-normal text-muted-foreground">
                  {t(`notifications.channels.${channel}.description`)}
                </span>
              </span>
              <Checkbox
                id={`notif-${channel}`}
                aria-label={t(`notifications.channels.${channel}.title`)}
                checked={state.notifications[channel]}
                onCheckedChange={(checked) =>
                  setState({ ...state, notifications: { ...state.notifications, [channel]: Boolean(checked) } })
                }
              />
            </Label>
          ))}
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="outline" disabled={!hasChanges || saving} onClick={() => setState(stored)}>
          <RefreshCcw className="mr-2 h-4 w-4" aria-hidden />
          {t('actions.reset')}
        </Button>
        <Button onClick={save} disabled={!hasChanges || saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          <span>{t('actions.save')}</span>
        </Button>
      </div>
    </div>
  )
}
