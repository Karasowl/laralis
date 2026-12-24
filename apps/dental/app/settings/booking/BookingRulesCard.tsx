'use client'

import { useTranslations } from 'next-intl'
import { SwitchRow } from '@/components/settings/SwitchRow'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RULE_NAMES, RULES, type BookingForm, type Rule } from './booking-form'

interface BookingRulesCardProps {
  form: BookingForm
  onChange: (change: Partial<BookingForm>) => void
  wrong: Rule[]
}

export function BookingRulesCard({ form, onChange, wrong }: BookingRulesCardProps) {
  const t = useTranslations('settings.booking')
  const { rules, config } = form
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('rules_title')}</CardTitle>
        <CardDescription>{t('rules_description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        {RULE_NAMES.map((rule) => {
          const isWrong = wrong.includes(rule)
          return (
            <div key={rule} className="space-y-2">
              <Label htmlFor={rule}>{t(rule)}</Label>
              <Input
                id={rule}
                inputMode="numeric"
                value={rules[rule]}
                onChange={(event) => onChange({ rules: { ...rules, [rule]: event.target.value } })}
                aria-invalid={isWrong}
                aria-describedby={`${rule}-help`}
              />
              <p id={`${rule}-help`} role={isWrong ? 'alert' : undefined} className={isWrong ? 'text-sm text-destructive' : 'text-xs text-muted-foreground'}>
                {isWrong ? t('errors.between', RULES[rule]) : t(`${rule}_help`)}
              </p>
            </div>
          )
        })}
        {(['require_phone', 'require_notes'] as const).map((option) => (
          <SwitchRow
            key={option}
            id={option}
            label={t(option)}
            description={t(`${option}_desc`)}
            checked={config[option]}
            onCheckedChange={(checked) => onChange({ config: { ...config, [option]: checked } })}
          />
        ))}
      </CardContent>
    </Card>
  )
}
