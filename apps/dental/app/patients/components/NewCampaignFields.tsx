'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { FIELD_HEIGHT } from '@/app/treatments/components/PickerField'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { SelectOption } from '@/components/ui/select-with-create'
import { cn } from '@/lib/utils'

interface NewCampaignFieldsProps {
  platforms: SelectOption[]
  onCreate: (campaign: { name: string; platform_id: string }) => Promise<void>
  /** Left out when there is no campaign to go back to */
  onCancel?: () => void
}

/** Adds a campaign without leaving the form of the patient, which is why it is not a form of its own */
export function NewCampaignFields({ platforms, onCreate, onCancel }: NewCampaignFieldsProps) {
  const t = useTranslations()
  const nameRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [platformId, setPlatformId] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const isComplete = name.trim() !== '' && platformId !== ''

  useEffect(() => nameRef.current?.focus(), [])

  const create = async () => {
    if (!isComplete || isCreating) return
    setIsCreating(true)
    await onCreate({ name: name.trim(), platform_id: platformId })
    setIsCreating(false)
  }

  return (
    <div className="space-y-3 rounded-md border p-3 sm:col-span-2">
      <p className="text-sm font-medium">{t('patients.create_campaign_title')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="new-campaign-name" className="text-xs font-medium sm:text-sm">
            {t('patients.fields.name')}
            <span className="ml-1 text-destructive">*</span>
          </Label>
          <Input
            ref={nameRef}
            id="new-campaign-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              // Enter would save the patient, with the campaign still missing
              event.preventDefault()
              void create()
            }}
            placeholder={t('patients.campaign_name_placeholder')}
            className={cn('mt-1', FIELD_HEIGHT)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="new-campaign-platform" className="text-xs font-medium sm:text-sm">
            {t('patients.fields.platform')}
            <span className="ml-1 text-destructive">*</span>
          </Label>
          <select
            id="new-campaign-platform"
            value={platformId}
            onChange={(event) => setPlatformId(event.target.value)}
            className={cn('mt-1 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary', FIELD_HEIGHT)}
          >
            <option value="">{t('patients.select_platform')}</option>
            {platforms.map((platform) => (
              <option key={platform.value} value={platform.value}>{platform.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={isCreating}>
            {t('common.cancel')}
          </Button>
        )}
        <Button type="button" onClick={create} disabled={!isComplete || isCreating}>
          {t(isCreating ? 'common.saving' : 'common.create')}
        </Button>
      </div>
    </div>
  )
}
