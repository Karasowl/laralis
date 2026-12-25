'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import { Loader2, RefreshCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { usePermissions } from '@/hooks/use-permissions'
import { useUnsavedWork } from '@/hooks/use-unsaved-work'
import { cn } from '@/lib/utils'

const LOCALES = ['es', 'en'] as const
const THEMES = ['light', 'dark', 'system'] as const

type Locale = (typeof LOCALES)[number]

export function PreferencesClient() {
  const t = useTranslations('settings.preferences')
  const locale = useLocale() as Locale
  const { theme, themes, setTheme } = useTheme()
  const { can } = usePermissions()
  // The language and the theme are the ones on the screen: both can be changed from the header too
  const [stored, setStored] = useState(locale)
  const [chosen, setChosen] = useState(locale)
  const [saving, setSaving] = useState(false)
  const hasChanges = chosen !== stored
  useUnsavedWork(hasChanges)

  const save = async () => {
    setSaving(true)
    const response = await fetch('/api/settings/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locale: chosen, theme: theme ?? 'system' }),
    }).catch(() => null)
    setSaving(false)
    if (!response?.ok) {
      toast.error(t('messages.saveFailed'))
      return
    }
    setStored(chosen)
    toast.success(t('messages.saveSuccess'))
    if (chosen !== locale) {
      document.cookie = `locale=${chosen}; path=/; max-age=${60 * 60 * 24 * 365}`
      window.location.reload()
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('language.title')}</CardTitle>
          <CardDescription>{t('language.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2 md:max-w-md">
            <Label htmlFor="locale">{t('language.label')}</Label>
            <Select value={chosen} onValueChange={(value: Locale) => setChosen(value)}>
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

      {/* The page of the link does not open without this permission */}
      {can('settings.view') && (
        <p className="text-sm text-muted-foreground">
          {t.rich('device_alerts', {
            link: (label) => (
              <Link href="/settings/notifications" className="font-medium text-primary underline underline-offset-4">
                {label}
              </Link>
            ),
          })}
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="outline" disabled={!hasChanges || saving} onClick={() => setChosen(stored)}>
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
