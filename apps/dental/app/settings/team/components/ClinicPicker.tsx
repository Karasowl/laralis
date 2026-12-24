'use client'

import { useTranslations } from 'next-intl'
import { Checkbox } from '@/components/ui/checkbox'
import { useWorkspace } from '@/contexts/workspace-context'

interface ClinicPickerProps {
  legend: string
  hint?: string
  value: string[]
  onChange: (clinicIds: string[]) => void
  /** Offers "all the clinics", which is stored as an empty list. */
  allowAll?: boolean
}

/** Chooses clinics. There is always at least one: an empty list means all of them. */
export function ClinicPicker({ legend, hint, value, onChange, allowAll = false }: ClinicPickerProps) {
  const t = useTranslations('team.allowedClinics')
  const { clinics } = useWorkspace()
  if (clinics.length === 0) return null

  const all = allowAll && value.length === 0
  const toggle = (id: string, checked: boolean) => {
    const next = checked ? [...value, id] : value.filter((clinicId) => clinicId !== id)
    if (next.length > 0) onChange(next)
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{legend}</legend>
      {allowAll && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Checkbox
            checked={all}
            onCheckedChange={(checked) => onChange(checked ? [] : clinics.map((clinic) => clinic.id))}
          />
          <span>{t('all')}</span>
        </label>
      )}
      {!all && (
        <div className="rounded-md border border-border/70 px-3 py-1">
          {clinics.map((clinic) => (
            <label key={clinic.id} className="flex min-h-11 items-center gap-2 text-sm">
              <Checkbox
                checked={value.includes(clinic.id)}
                disabled={value.length === 1 && value.includes(clinic.id)}
                onCheckedChange={(checked) => toggle(clinic.id, Boolean(checked))}
              />
              <span className="min-w-0 break-words">{clinic.name}</span>
            </label>
          ))}
        </div>
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </fieldset>
  )
}
