'use client'

import { useTranslations } from 'next-intl'
import { Bell, Building2, Clock, MessageSquare, User } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { SMSConfig } from '@/lib/sms/types'
import { SecretInput } from './SecretInput'
import { SwitchRow } from '@/components/settings/SwitchRow'

const EVENTS = ['on_treatment_created', 'on_treatment_updated', 'reminder_24h', 'reminder_2h'] as const

interface SMSSettingsCardProps {
  settings: SMSConfig
  savedSecrets: string[]
  onChange: (settings: SMSConfig) => void
}

export function SMSSettingsCard({ settings, savedSecrets, onChange }: SMSSettingsCardProps) {
  const t = useTranslations('settings.notifications.sms')
  const change = (next: Partial<SMSConfig>) => onChange({ ...settings, ...next })
  const changeStaff = (next: Partial<SMSConfig['staff']>) => change({ staff: { ...settings.staff, ...next } })

  const eventRows = (recipient: 'patient' | 'staff') =>
    EVENTS.map((event) => {
      const text = recipient === 'staff' ? `staff_${event}` : event
      const Icon = event.startsWith('reminder') ? Clock : Bell
      return (
        <SwitchRow
          key={event}
          id={`sms-${recipient}-${event}`}
          label={t(text)}
          description={t(`${text}_desc`)}
          icon={<Icon className="h-4 w-4" aria-hidden />}
          checked={settings[recipient][event]}
          onCheckedChange={(checked) => change({ [recipient]: { ...settings[recipient], [event]: checked } })}
        />
      )
    })

  const phone = (key: 'phone' | 'extra_phone', id: string, label: string) => (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="tel"
        value={settings.staff[key]}
        onChange={(event) => changeStaff({ [key]: event.target.value })}
        placeholder="+525512345678"
      />
    </div>
  )

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-green-500/10 p-2">
            <MessageSquare className="h-5 w-5 text-green-500" aria-hidden />
          </div>
          <div className="min-w-0">
            <CardTitle>{t('title')}</CardTitle>
            <CardDescription>{t('description')}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <SwitchRow
          id="sms-enabled"
          label={t('switch')}
          checked={settings.enabled}
          onCheckedChange={(enabled) => change({ enabled })}
        />
        <fieldset disabled={!settings.enabled} className="min-w-0 space-y-6 disabled:opacity-50">
          <div className="space-y-4 rounded-lg border p-4">
            <h3 className="text-sm font-semibold">{t('twilio_config')}</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="sms-twilio-sid">{t('twilio_account_sid')}</Label>
                <Input
                  id="sms-twilio-sid"
                  value={settings.twilio_account_sid ?? ''}
                  onChange={(event) => change({ twilio_account_sid: event.target.value })}
                  autoComplete="off"
                />
              </div>
              <SecretInput
                id="sms-twilio-token"
                label={t('twilio_auth_token')}
                value={settings.twilio_auth_token ?? ''}
                isSaved={savedSecrets.includes('sms.twilio_auth_token')}
                onChange={(twilio_auth_token) => change({ twilio_auth_token })}
              />
              <div className="space-y-2">
                <Label htmlFor="sms-twilio-phone">{t('twilio_phone_number')}</Label>
                <Input
                  id="sms-twilio-phone"
                  type="tel"
                  value={settings.twilio_phone_number ?? ''}
                  onChange={(event) => change({ twilio_phone_number: event.target.value })}
                  placeholder="+14155238886"
                />
                <p className="text-xs text-muted-foreground">{t('twilio_phone_help')}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="sms-country-code">{t('country_code')}</Label>
                <Input
                  id="sms-country-code"
                  inputMode="numeric"
                  value={settings.default_country_code}
                  onChange={(event) => change({ default_country_code: event.target.value.replace(/\D/g, '') })}
                  placeholder="52"
                />
                <p className="text-xs text-muted-foreground">{t('country_code_help')}</p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <User className="h-4 w-4 text-blue-500" aria-hidden />
              {t('patient_section')}
            </h3>
            <p className="text-xs text-muted-foreground">{t('patient_section_description')}</p>
            {eventRows('patient')}
          </div>

          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Building2 className="h-4 w-4 text-purple-500" aria-hidden />
              {t('staff_section')}
            </h3>
            <SwitchRow
              id="sms-staff-enabled"
              label={t('staff_switch')}
              description={t('staff_section_description')}
              checked={settings.staff.enabled}
              onCheckedChange={(enabled) => changeStaff({ enabled })}
            />
            <fieldset disabled={!settings.enabled || !settings.staff.enabled} className="min-w-0 space-y-3 disabled:opacity-50">
              <div className="grid gap-4 sm:grid-cols-2">
                {phone('phone', 'sms-staff-phone', t('staff_phone'))}
                {phone('extra_phone', 'sms-extra-phone', t('extra_phone'))}
              </div>
              {eventRows('staff')}
            </fieldset>
          </div>
        </fieldset>
      </CardContent>
    </Card>
  )
}
