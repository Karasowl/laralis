'use client'

import { useTranslations } from 'next-intl'
import { ExternalLink, MessageSquare } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { WhatsAppProvider } from '@/lib/whatsapp/types'
import { SecretInput } from './SecretInput'
import { SwitchRow } from '@/components/settings/SwitchRow'

export interface WhatsAppSettings {
  enabled: boolean
  provider: WhatsAppProvider
  twilio_account_sid: string
  twilio_auth_token: string
  twilio_phone_number: string
  dialog360_api_key: string
  default_country_code: string
  send_confirmations: boolean
  send_reminders: boolean
  reminder_hours_before: number
}

const PROVIDERS: Record<WhatsAppProvider, { name: string; docs: string }> = {
  twilio: { name: 'Twilio', docs: 'https://www.twilio.com/docs/whatsapp' },
  '360dialog': { name: '360dialog', docs: 'https://docs.360dialog.com/' },
}
const COUNTRIES: Array<[code: string, region: string]> = [
  ['52', 'MX'], ['1', 'US'], ['34', 'ES'], ['57', 'CO'], ['54', 'AR'], ['56', 'CL'], ['51', 'PE'],
]

interface WhatsAppSettingsCardProps {
  settings: WhatsAppSettings
  savedSecrets: string[]
  onChange: (settings: WhatsAppSettings) => void
}

export function WhatsAppSettingsCard({ settings, savedSecrets, onChange }: WhatsAppSettingsCardProps) {
  const t = useTranslations('settings.notifications.whatsapp')
  const change = (next: Partial<WhatsAppSettings>) => onChange({ ...settings, ...next })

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
          id="whatsapp-enabled"
          label={t('switch')}
          checked={settings.enabled}
          onCheckedChange={(enabled) => change({ enabled })}
        />
        {settings.enabled && (
          <>
            <div className="space-y-4 rounded-lg border p-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="whatsapp-provider">{t('provider')}</Label>
                  <Select value={settings.provider} onValueChange={(provider) => change({ provider: provider as WhatsAppProvider })}>
                    <SelectTrigger id="whatsapp-provider">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(PROVIDERS).map(([id, { name }]) => (
                        <SelectItem key={id} value={id}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <a
                    href={PROVIDERS[settings.provider].docs}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1 text-sm text-primary hover:underline"
                  >
                    {t('docs', { provider: PROVIDERS[settings.provider].name })}
                    <ExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="whatsapp-country">{t('default_country_code')}</Label>
                  <Select
                    value={settings.default_country_code}
                    onValueChange={(default_country_code) => change({ default_country_code })}
                  >
                    <SelectTrigger id="whatsapp-country">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COUNTRIES.map(([code, region]) => (
                        <SelectItem key={code} value={code}>
                          {`+${code} ${t(`countries.${region}`)}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {settings.provider === 'twilio' ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="twilio-sid">{t('twilio_account_sid')}</Label>
                    <Input
                      id="twilio-sid"
                      value={settings.twilio_account_sid}
                      onChange={(event) => change({ twilio_account_sid: event.target.value })}
                      autoComplete="off"
                    />
                  </div>
                  <SecretInput
                    id="twilio-token"
                    label={t('twilio_auth_token')}
                    value={settings.twilio_auth_token}
                    isSaved={savedSecrets.includes('whatsapp.twilio_auth_token')}
                    onChange={(twilio_auth_token) => change({ twilio_auth_token })}
                  />
                  <div className="space-y-2">
                    <Label htmlFor="twilio-phone">{t('twilio_phone_number')}</Label>
                    <Input
                      id="twilio-phone"
                      value={settings.twilio_phone_number}
                      onChange={(event) => change({ twilio_phone_number: event.target.value })}
                      placeholder="whatsapp:+14155238886"
                    />
                    <p className="text-xs text-muted-foreground">{t('twilio_phone_hint')}</p>
                  </div>
                </div>
              ) : (
                <SecretInput
                  id="dialog360-key"
                  label={t('dialog360_api_key')}
                  value={settings.dialog360_api_key}
                  isSaved={savedSecrets.includes('whatsapp.dialog360_api_key')}
                  onChange={(dialog360_api_key) => change({ dialog360_api_key })}
                />
              )}
            </div>
            <div className="space-y-3">
              <SwitchRow
                id="whatsapp-confirmations"
                label={t('send_confirmations')}
                description={t('send_confirmations_desc')}
                checked={settings.send_confirmations}
                onCheckedChange={(send_confirmations) => change({ send_confirmations })}
              />
              <SwitchRow
                id="whatsapp-reminders"
                label={t('send_reminders')}
                description={t('send_reminders_desc')}
                checked={settings.send_reminders}
                onCheckedChange={(send_reminders) => change({ send_reminders })}
              />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
