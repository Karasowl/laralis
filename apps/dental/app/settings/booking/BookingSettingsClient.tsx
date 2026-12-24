'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, RefreshCcw } from 'lucide-react'
import { toast } from 'sonner'
import { LoadProblem } from '@/components/settings/LoadProblem'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { usePermissions } from '@/hooks/use-permissions'
import { useUnsavedWork } from '@/hooks/use-unsaved-work'
import { findProblems, hasProblems, toForm, toRequest, type BookingForm, type FormProblems } from './booking-form'
import { BookingHoursCard } from './BookingHoursCard'
import { BookingLinkCard } from './BookingLinkCard'
import { BookingRulesCard } from './BookingRulesCard'
import { BookingServicesCard, type BookingService } from './BookingServicesCard'

const URL = '/api/settings/booking'
const NO_PROBLEMS: FormProblems = { rules: [], days: [], services: false }

export function BookingSettingsClient() {
  const t = useTranslations('settings.booking')
  const { can } = usePermissions()
  const [stored, setStored] = useState<{ form: BookingForm; services: BookingService[] } | null>(null)
  const [form, setForm] = useState<BookingForm | null>(null)
  const [failure, setFailure] = useState<{ status?: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [problems, setProblems] = useState(NO_PROBLEMS)
  const [slugError, setSlugError] = useState<string>()

  const hasChanges = stored !== null && JSON.stringify(form) !== JSON.stringify(stored.form)
  useUnsavedWork(hasChanges)

  const load = useCallback(async () => {
    setFailure(null)
    const response = await fetch(URL).catch(() => null)
    if (!response?.ok) {
      setFailure({ status: response?.status })
      return
    }
    const { data } = await response.json()
    const next = toForm(data)
    setStored({ form: next, services: data.services })
    setForm(next)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  if (failure) return <LoadProblem status={failure.status} message={t('load_error')} onRetry={load} />
  if (!form || !stored) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-72 w-full rounded-lg" />
        <Skeleton className="h-72 w-full rounded-lg" />
        <Skeleton className="h-96 w-full rounded-lg" />
      </div>
    )
  }

  const change = (next: Partial<BookingForm>) => {
    const changed = { ...form, ...next }
    setForm(changed)
    // A warning goes away as soon as it is solved.
    if (hasProblems(problems)) setProblems(findProblems(changed))
    if ('slug' in next) setSlugError(undefined)
  }

  const save = async () => {
    const found = findProblems(form)
    setProblems(found)
    if (hasProblems(found)) {
      toast.error(t('errors.review'))
      return
    }
    setSaving(true)
    const response = await fetch(URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toRequest(form)),
    }).catch(() => null)
    if (response?.ok) {
      toast.success(t('save_success'))
      await load()
    } else {
      const { code } = (await response?.json().catch(() => null)) ?? {}
      if (code === 'SLUG_TAKEN') setSlugError(t('errors.slug_taken'))
      toast.error(t(code === 'SLUG_TAKEN' ? 'errors.review' : response?.status === 403 ? 'errors.not_allowed' : 'save_error'))
    }
    setSaving(false)
  }

  const undo = () => {
    setForm(stored.form)
    setProblems(NO_PROBLEMS)
    setSlugError(undefined)
  }

  return (
    <div className="space-y-6">
      <fieldset disabled={!can('settings.edit') || saving} className="min-w-0 space-y-6">
        <BookingLinkCard
          enabled={form.config.enabled}
          onEnabledChange={(enabled) => change({ config: { ...form.config, enabled } })}
          slug={form.slug}
          onSlugChange={(slug) => change({ slug })}
          slugError={slugError}
          savedSlug={stored.form.slug || null}
          isOpen={stored.form.config.enabled}
        />
        <fieldset disabled={!form.config.enabled} className="min-w-0 space-y-6 disabled:opacity-50">
          <BookingServicesCard
            services={stored.services}
            selected={form.serviceIds}
            onChange={(serviceIds) => change({ serviceIds })}
            isMissing={problems.services}
          />
          <BookingHoursCard
            hours={form.config.working_hours}
            onChange={(working_hours) => change({ config: { ...form.config, working_hours } })}
            wrong={problems.days}
          />
          <BookingRulesCard form={form} onChange={change} wrong={problems.rules} />
          <Card>
            <CardHeader>
              <CardTitle>{t('messages_title')}</CardTitle>
              <CardDescription>{t('messages_description')}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              {(['welcome_message', 'confirmation_message'] as const).map((message) => (
                <div key={message} className="space-y-2">
                  <Label htmlFor={message}>{t(message)}</Label>
                  <Textarea
                    id={message}
                    maxLength={500}
                    value={form.config[message] ?? ''}
                    onChange={(event) => change({ config: { ...form.config, [message]: event.target.value || null } })}
                    placeholder={t(`${message}_placeholder`)}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </fieldset>
      </fieldset>

      {can('settings.edit') && (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={!hasChanges || saving} onClick={undo}>
            <RefreshCcw className="mr-2 h-4 w-4" aria-hidden />
            {t('undo')}
          </Button>
          <Button onClick={save} disabled={!hasChanges || saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            <span>{t('save')}</span>
          </Button>
        </div>
      )}
    </div>
  )
}
