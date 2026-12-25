'use client'

import { useTranslations } from 'next-intl'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface SecretInputProps {
  id: string
  label: string
  value: string
  /** There is one stored. It never comes back to the screen: it can only be replaced. */
  isSaved: boolean
  onChange: (value: string) => void
}

export function SecretInput({ id, label, value, isSaved, onChange }: SecretInputProps) {
  const t = useTranslations('settings.notifications')
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={isSaved ? t('secretSaved') : undefined}
        autoComplete="new-password"
      />
    </div>
  )
}
