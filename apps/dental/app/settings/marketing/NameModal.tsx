'use client'

import { useEffect, useState, type ChangeEvent } from 'react'
import { useTranslations } from 'next-intl'
import { InputField, SelectField } from '@/components/ui/form-field'
import { FormModal } from '@/components/ui/form-modal'
import type { Platform } from './PlatformList'

interface NameModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  label: string
  placeholder: string
  initialName: string
  /** Asks in which one of these it goes, as a new campaign needs. */
  platforms?: Platform[]
  /** Returns whether it was saved. If not, the dialog stays open with what was written. */
  onSave: (name: string, platformId: string) => Promise<boolean>
}

/** Asks for the name of a platform or a campaign. */
export function NameModal({ open, onOpenChange, title, label, placeholder, initialName, platforms, onSave }: NameModalProps) {
  const t = useTranslations('settings.marketing')
  const tCommon = useTranslations('common')
  const [name, setName] = useState(initialName)
  const [platformId, setPlatformId] = useState('')
  const [missing, setMissing] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(initialName)
    setPlatformId('')
    setMissing(false)
  }, [open, initialName])

  const submit = async () => {
    if (!name.trim() || (platforms && !platformId)) {
      setMissing(true)
      return
    }
    setSaving(true)
    if (await onSave(name.trim(), platformId)) onOpenChange(false)
    setSaving(false)
  }

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => !saving && onOpenChange(next)}
      title={title}
      submitLabel={tCommon('save')}
      cancelLabel={tCommon('cancel')}
      onSubmit={submit}
      isSubmitting={saving}
      maxWidth="sm"
    >
      <div className="space-y-4">
        <InputField
          id="marketing-name"
          label={label}
          value={name}
          onChange={(event: string | number | ChangeEvent<HTMLInputElement>) => {
            setName(typeof event === 'object' ? event.target.value : String(event))
            setMissing(false)
          }}
          placeholder={placeholder}
          error={missing && !name.trim() ? t('nameRequired') : undefined}
          required
        />
        {platforms && (
          <SelectField
            id="marketing-platform"
            label={t('campaignPlatform')}
            value={platformId}
            onChange={setPlatformId}
            options={platforms.map(({ id, display_name }) => ({ value: id, label: display_name }))}
            error={missing && !platformId ? t('platformRequired') : undefined}
            required
          />
        )}
      </div>
    </FormModal>
  )
}
