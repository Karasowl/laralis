'use client'

import { useEffect, useState, type ChangeEvent } from 'react'
import { useTranslations } from 'next-intl'
import { InputField } from '@/components/ui/form-field'
import { FormModal } from '@/components/ui/form-modal'

interface NameModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  label: string
  placeholder: string
  initialName: string
  /** Returns whether it was saved. If not, the dialog stays open with what was written. */
  onSave: (name: string) => Promise<boolean>
}

/** Asks for the name of a platform or a campaign. */
export function NameModal({ open, onOpenChange, title, label, placeholder, initialName, onSave }: NameModalProps) {
  const t = useTranslations('settings.marketing')
  const tCommon = useTranslations('common')
  const [name, setName] = useState(initialName)
  const [missing, setMissing] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(initialName)
    setMissing(false)
  }, [open, initialName])

  const submit = async () => {
    if (!name.trim()) {
      setMissing(true)
      return
    }
    setSaving(true)
    if (await onSave(name.trim())) onOpenChange(false)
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
      <InputField
        id="marketing-name"
        label={label}
        value={name}
        onChange={(event: string | number | ChangeEvent<HTMLInputElement>) => {
          setName(typeof event === 'object' ? event.target.value : String(event))
          setMissing(false)
        }}
        placeholder={placeholder}
        error={missing ? t('nameRequired') : undefined}
        required
      />
    </FormModal>
  )
}
