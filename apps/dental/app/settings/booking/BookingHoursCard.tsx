'use client'

import { useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { DAYS, type TimeRange } from './booking-form'

const USUAL: TimeRange = { start: '09:00', end: '18:00' }

interface BookingHoursCardProps {
  hours: Record<string, TimeRange | null>
  onChange: (hours: Record<string, TimeRange | null>) => void
  wrong: string[]
}

export function BookingHoursCard({ hours, onChange, wrong }: BookingHoursCardProps) {
  const t = useTranslations('settings.booking')
  const tDays = useTranslations('time.workingDays.days')
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('hours_title')}</CardTitle>
        <CardDescription>{t('hours_description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {DAYS.map((day) => {
          const range = hours[day]
          const name = tDays(`${day}.full`)
          return (
            <div key={day} className="rounded-lg border px-4 py-2">
              <div className="flex flex-col gap-x-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-h-11 items-center gap-3">
                  <Switch
                    id={`day-${day}`}
                    aria-label={name}
                    checked={Boolean(range)}
                    onCheckedChange={(open) => onChange({ ...hours, [day]: open ? USUAL : null })}
                  />
                  <Label htmlFor={`day-${day}`} className="flex min-h-11 cursor-pointer items-center">
                    {name}
                  </Label>
                </div>
                {range && (
                  <div className="flex items-center gap-2 pb-2 sm:pb-0">
                    {(['start', 'end'] as const).map((edge) => (
                      <Input
                        key={edge}
                        type="time"
                        aria-label={t(`hours_${edge}`, { day: name })}
                        aria-invalid={wrong.includes(day)}
                        value={range[edge]}
                        onChange={(event) => onChange({ ...hours, [day]: { ...range, [edge]: event.target.value } })}
                        className="min-w-0 flex-1 sm:w-32 sm:flex-none"
                      />
                    ))}
                  </div>
                )}
              </div>
              {wrong.includes(day) && (
                <p role="alert" className="pb-2 text-sm text-destructive">
                  {t('errors.hours')}
                </p>
              )}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
