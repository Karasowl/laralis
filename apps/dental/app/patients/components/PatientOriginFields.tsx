'use client'

import { useMemo, useState } from 'react'
import { useWatch, type UseFormReturn } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { Globe, Megaphone, Users } from 'lucide-react'
import { PICKER_CLASS, PickerField, withCurrentOption } from '@/app/treatments/components/PickerField'
import { useIsOpen } from '@/app/treatments/components/window-helpers'
import { Button } from '@/components/ui/button'
import { TouchRadioGroup } from '@/components/ui/mobile-form-advanced'
import { SelectWithCreate } from '@/components/ui/select-with-create'
import type { PatientOrigins, Platform } from '@/hooks/use-patients'
import { ACQUISITION_TYPES, resolveAcquisitionType, type AcquisitionType } from '@/lib/patients/acquisition'
import { toPatientOptions } from '@/lib/patients/patient-options'
import type { Patient } from '@/lib/types'
import type { ZPatientForm } from '@/lib/zod'
import { NewCampaignFields } from './NewCampaignFields'

interface PatientOriginFieldsProps {
  form: UseFormReturn<ZPatientForm>
  patients: Patient[]
  origins: PatientOrigins
  /** The patient being edited: keeps an origin that is no longer offered, and did not refer themself */
  patient?: Patient
  campaignError?: string
}

const DETAILS = ['campaign_id', 'referred_by_patient_id', 'platform_id'] as const

const LABELS: Record<AcquisitionType, string> = {
  campaign: 'patients.acquisition.campaigns',
  referral: 'patients.acquisition.referrals',
  organic: 'patients.acquisition.organic',
  direct: 'patients.acquisition.came_directly',
}

const EXPLANATIONS = {
  campaign: { icon: <Megaphone className="h-4 w-4 text-primary" />, text: 'patients.acquisition.campaign_selected' },
  referral: { icon: <Users className="h-4 w-4 text-green-500" />, text: 'patients.acquisition.referral_selected' },
  organic: { icon: <Globe className="h-4 w-4 text-purple-500" />, text: 'patients.acquisition.organic_selected' },
}

const toOption = ({ id, name }: { id: string; name: string }) => ({ value: id, label: name })
const toPlatformOption = (platform: Platform) => ({ value: platform.id, label: platform.display_name || platform.name })

export function PatientOriginFields({ form, patients, origins, patient, campaignError }: PatientOriginFieldsProps) {
  const t = useTranslations()
  const isOpen = useIsOpen()
  const [isAddingCampaign, setIsAddingCampaign] = useState(false)
  const [acquisition_type, campaign_id, referred_by_patient_id, platform_id] = useWatch({
    control: form.control,
    name: ['acquisition_type', ...DETAILS],
  })
  const type = resolveAcquisitionType({ acquisition_type, campaign_id, referred_by_patient_id, platform_id })

  const campaignOptions = useMemo(() => withCurrentOption(
    origins.campaigns.filter((campaign) => campaign.is_active).map(toOption),
    patient?.campaign && toOption(patient.campaign)
  ), [origins.campaigns, patient])
  const platformOptions = useMemo(() => withCurrentOption(
    origins.platforms.map(toPlatformOption),
    patient?.platform && toPlatformOption(patient.platform)
  ), [origins.platforms, patient])
  const referrerOptions = useMemo(() => withCurrentOption(
    toPatientOptions(patients.filter(({ id }) => id !== patient?.id)),
    patient?.referred_by && toPatientOptions([patient.referred_by])[0]
  ), [patients, patient])

  const setDetail = (field: (typeof DETAILS)[number]) => (value: string) =>
    form.setValue(field, value, { shouldDirty: true, shouldValidate: true })

  const changeType = (value: string) => {
    if (value === (type ?? '')) return
    form.setValue('acquisition_type', value as AcquisitionType | '', { shouldDirty: true })
    DETAILS.forEach((field) => form.setValue(field, ''))
    form.clearErrors('campaign_id')
    setIsAddingCampaign(false)
  }

  const { createCampaign } = origins
  const hasNoCampaigns = origins.status === 'ready' && campaignOptions.length === 0
  const explanation = type && type !== 'direct' ? EXPLANATIONS[type] : null
  const needsList = type === 'campaign' || type === 'organic'

  return (
    <>
      <TouchRadioGroup
        label={t('patients.fields.acquisition_source')}
        value={type ?? ''}
        onChange={changeType}
        options={[
          ...ACQUISITION_TYPES.map((value) => ({ value, label: t(LABELS[value]) })),
          // Marked until somebody knows it, and the way back from one chosen by mistake
          { value: '', label: t('patients.acquisition.not_recorded') },
        ]}
      />

      {type === 'campaign' && (
        <div className="grid items-end gap-3 sm:col-span-2 sm:grid-cols-2">
          <PickerField
            id="patient-campaign_id"
            label={t('patients.fields.campaign')}
            error={campaignError}
            required={origins.status !== 'unavailable'}
          >
            <SelectWithCreate
              value={campaign_id}
              onValueChange={setDetail('campaign_id')}
              options={campaignOptions}
              placeholder={origins.status === 'loading' ? t('common.loading') : t('patients.select_campaign')}
              searchPlaceholder={t('patients.search_campaign')}
              emptyText={t('patients.no_campaigns_found')}
              className={PICKER_CLASS}
            />
          </PickerField>
          {createCampaign && origins.status === 'ready' && !hasNoCampaigns && !isAddingCampaign && (
            <Button type="button" variant="outline" className="h-auto min-h-[44px] whitespace-normal" onClick={() => setIsAddingCampaign(true)}>
              {t('patients.create_new_campaign')}
            </Button>
          )}
        </div>
      )}

      {createCampaign && type === 'campaign' && (isAddingCampaign || hasNoCampaigns) && (
        <NewCampaignFields
          platforms={platformOptions}
          onCreate={async (campaign) => {
            const created = await createCampaign(campaign)
            // Every patient uses the same form, and by now it may be the one of somebody else
            if (!created || !isOpen.current) return
            setIsAddingCampaign(false)
            // Or another origin was chosen while it was on its way
            const now = form.getValues()
            if (now.acquisition_type !== acquisition_type || now.campaign_id !== campaign_id) return
            setDetail('campaign_id')(created.id)
          }}
          onCancel={hasNoCampaigns ? undefined : () => setIsAddingCampaign(false)}
        />
      )}

      {type === 'referral' && (
        <PickerField id="patient-referred_by_patient_id" label={t('patients.fields.select_referrer')}>
          <SelectWithCreate
            value={referred_by_patient_id}
            onValueChange={setDetail('referred_by_patient_id')}
            options={referrerOptions}
            placeholder={t('patients.select_referrer_patient')}
            searchPlaceholder={t('patients.search_patient')}
            emptyText={t('patients.no_patients_found')}
            className={PICKER_CLASS}
          />
        </PickerField>
      )}

      {type === 'organic' && (
        <PickerField id="patient-platform_id" label={t('patients.fields.platform')}>
          <SelectWithCreate
            value={platform_id}
            onValueChange={setDetail('platform_id')}
            options={platformOptions}
            placeholder={origins.status === 'loading' ? t('common.loading') : t('patients.select_platform')}
            searchPlaceholder={t('patients.search_platform')}
            emptyText={t('patients.no_platforms_found')}
            className={PICKER_CLASS}
          />
        </PickerField>
      )}

      {explanation && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/50 p-4 text-sm font-medium sm:col-span-2">
          {explanation.icon}
          <span>{t(needsList && origins.status === 'unavailable' ? 'patients.origins_unavailable' : explanation.text)}</span>
        </div>
      )}
    </>
  )
}
