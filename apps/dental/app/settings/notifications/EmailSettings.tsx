'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SwitchRow } from '@/components/settings/SwitchRow'
import type { NotificationSettings } from './settings'

const HOURS = [1, 2, 4, 12, 24, 48]

interface EmailSettingsProps {
  settings: NotificationSettings
  onChange: (change: Partial<NotificationSettings>) => void
  /** There are changes without saving: a test would use the old settings. */
  hasChanges: boolean
  replyToError?: string
}

export function EmailSettings({ settings, onChange, hasChanges, replyToError }: EmailSettingsProps) {
  const t = useTranslations('settings.notifications')
  const [testing, setTesting] = useState(false)

  const sendTest = async () => {
    setTesting(true)
    const response = await fetch('/api/settings/notifications/test', { method: 'POST' }).catch(() => null)
    if (response?.ok) toast.success(t('testEmailSent'))
    else toast.error(t('testEmailError'))
    setTesting(false)
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-2">
            <Mail className="h-5 w-5 text-primary" aria-hidden />
          </div>
          <div className="min-w-0">
            <CardTitle>{t('email_enabled')}</CardTitle>
            <CardDescription>{t('email_enabled_description')}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <SwitchRow
          id="email-enabled"
          label={t('email_switch')}
          checked={settings.email_enabled}
          onCheckedChange={(email_enabled) => onChange({ email_enabled })}
        />
        <fieldset disabled={!settings.email_enabled} className="min-w-0 space-y-6 disabled:opacity-50">
          <div className="space-y-3">
            <SwitchRow
              id="confirmation-enabled"
              label={t('confirmation_enabled')}
              description={t('confirmation_enabled_description')}
              checked={settings.confirmation_enabled}
              onCheckedChange={(confirmation_enabled) => onChange({ confirmation_enabled })}
            />
            <SwitchRow
              id="reminder-enabled"
              label={t('reminder_enabled')}
              description={t('reminder_enabled_description')}
              checked={settings.reminder_enabled}
              onCheckedChange={(reminder_enabled) => onChange({ reminder_enabled })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="reminder-hours">{t('reminder_hours_before')}</Label>
            <Select
              value={String(settings.reminder_hours_before)}
              onValueChange={(value) => onChange({ reminder_hours_before: Number(value) })}
              disabled={!settings.email_enabled || !settings.reminder_enabled}
            >
              <SelectTrigger id="reminder-hours" className="w-full md:w-[300px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from(new Set([...HOURS, settings.reminder_hours_before]))
                  .sort((left, right) => left - right)
                  .map((hours) => (
                    <SelectItem key={hours} value={String(hours)}>
                      {t('hours_option', { count: hours })}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sender-name">{t('sender_name')}</Label>
              <Input
                id="sender-name"
                maxLength={100}
                value={settings.sender_name ?? ''}
                onChange={(event) => onChange({ sender_name: event.target.value || null })}
                placeholder={t('sender_name_placeholder')}
              />
              <p className="text-xs text-muted-foreground">{t('sender_name_description')}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="reply-to">{t('reply_to_email')}</Label>
              <Input
                id="reply-to"
                type="email"
                value={settings.reply_to_email ?? ''}
                onChange={(event) => onChange({ reply_to_email: event.target.value || null })}
                placeholder={t('reply_to_email_placeholder')}
                aria-invalid={Boolean(replyToError)}
                aria-describedby={replyToError ? 'reply-to-error' : undefined}
              />
              {replyToError && (
                <p id="reply-to-error" role="alert" className="text-sm text-destructive">
                  {replyToError}
                </p>
              )}
            </div>
          </div>
          <div className="space-y-2">
            <Button type="button" variant="outline" onClick={sendTest} disabled={testing || hasChanges}>
              {testing && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <span>{t('testEmail')}</span>
            </Button>
            <p className="text-xs text-muted-foreground">{t(hasChanges ? 'saveBeforeTest' : 'testEmailDescription')}</p>
          </div>
        </fieldset>
      </CardContent>
    </Card>
  )
}
