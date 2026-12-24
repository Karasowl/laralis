'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Clock } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useCurrentClinic } from '@/hooks/use-current-clinic'
import { usePermissions } from '@/hooks/use-permissions'

/** Whether an appointment is marked as done by itself once its time passes. */
export function AutoCompleteCard() {
  const t = useTranslations('settings.calendar')
  const { currentClinic } = useCurrentClinic()
  const { can } = usePermissions()
  const [enabled, setEnabled] = useState(false)
  const [saving, setSaving] = useState(false)
  const stored = Boolean((currentClinic as { auto_complete_appointments?: boolean } | null)?.auto_complete_appointments)

  useEffect(() => setEnabled(stored), [stored, currentClinic?.id])

  const change = async (next: boolean) => {
    if (!currentClinic) return
    setSaving(true)
    const response = await fetch(`/api/clinics/${currentClinic.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auto_complete_appointments: next }),
    }).catch(() => null)
    if (response?.ok) {
      setEnabled(next)
      toast.success(t('saved'))
    } else {
      toast.error(t(response?.status === 403 ? 'errors.not_allowed' : 'errors.save'))
    }
    setSaving(false)
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-muted p-2">
            <Clock className="h-5 w-5 text-primary" aria-hidden />
          </div>
          <div className="min-w-0">
            <CardTitle className="text-lg">{t('autoComplete')}</CardTitle>
            <CardDescription>{t('autoCompleteDescription')}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="auto-complete" className="flex-1 space-y-0.5 py-2">
            <span className="block text-sm font-medium">{t('autoCompleteLabel')}</span>
            <span className="block text-xs font-normal text-muted-foreground">{t('autoCompleteHint')}</span>
          </Label>
          <Switch
            id="auto-complete"
            checked={enabled}
            onCheckedChange={change}
            disabled={saving || !currentClinic || !can('settings.edit')}
          />
        </div>
      </CardContent>
    </Card>
  )
}
