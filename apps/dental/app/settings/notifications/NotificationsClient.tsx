'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, RefreshCcw } from 'lucide-react'
import { toast } from 'sonner'
import { LoadProblem } from '@/components/settings/LoadProblem'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { usePermissions } from '@/hooks/use-permissions'
import { useUnsavedWork } from '@/hooks/use-unsaved-work'
import { EmailSettings } from './EmailSettings'
import { PushCard } from './PushCard'
import { toFormSettings, type NotificationSettings } from './settings'
import { SMSSettingsCard } from './SMSSettingsCard'
import { WhatsAppReadinessCard } from './WhatsAppReadinessCard'
import { WhatsAppSettingsCard } from './WhatsAppSettingsCard'

const URL = '/api/settings/notifications'

interface Stored {
  settings: NotificationSettings
  savedSecrets: string[]
}

export function NotificationsClient() {
  const t = useTranslations('settings.notifications')
  const { can } = usePermissions()
  const [stored, setStored] = useState<Stored | null>(null)
  const [state, setState] = useState<NotificationSettings | null>(null)
  const [failure, setFailure] = useState<{ status?: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [version, setVersion] = useState(0)
  const [replyToError, setReplyToError] = useState<string>()
  const hasChanges = stored !== null && JSON.stringify(state) !== JSON.stringify(stored.settings)
  useUnsavedWork(hasChanges)

  const load = useCallback(async () => {
    setFailure(null)
    const response = await fetch(URL).catch(() => null)
    if (!response?.ok) {
      // Without the real settings there is no form: saving an empty one would replace them.
      setFailure({ status: response?.status })
      return
    }
    const { saved_secrets: savedSecrets, ...data } = (await response.json()).data
    const settings = toFormSettings(data)
    setStored({ settings, savedSecrets })
    setState(settings)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  if (failure) return <LoadProblem status={failure.status} message={t('load_error')} onRetry={load} />
  if (!state || !stored) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-96 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    )
  }

  const change = (next: Partial<NotificationSettings>) => {
    setState({ ...state, ...next })
    if ('reply_to_email' in next) setReplyToError(undefined)
  }

  const save = async () => {
    if (state.reply_to_email && !/^\S+@\S+\.\S+$/.test(state.reply_to_email)) {
      setReplyToError(t('invalid_email'))
      document.getElementById('reply-to')?.focus()
      return
    }
    setSaving(true)
    const response = await fetch(URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    }).catch(() => null)
    if (response?.ok) {
      toast.success(t('saved_success'))
      await load()
      setVersion((previous) => previous + 1)
    } else toast.error(t(response?.status === 403 ? 'not_allowed' : 'save_error'))
    setSaving(false)
  }

  return (
    <div className="space-y-6" data-testid="notifications-settings-form">
      <fieldset disabled={!can('settings.edit') || saving} className="min-w-0 space-y-6">
        <EmailSettings settings={state} onChange={change} hasChanges={hasChanges} replyToError={replyToError} />
        <WhatsAppSettingsCard
          settings={state.whatsapp}
          savedSecrets={stored.savedSecrets}
          onChange={(whatsapp) => change({ whatsapp })}
        />
        <WhatsAppReadinessCard version={version} canTest={state.whatsapp.enabled && !hasChanges} hasChanges={hasChanges} />
        <SMSSettingsCard settings={state.sms} savedSecrets={stored.savedSecrets} onChange={(sms) => change({ sms })} />
      </fieldset>
      <PushCard />

      {can('settings.edit') && (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={!hasChanges || saving} onClick={() => setState(stored.settings)}>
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
