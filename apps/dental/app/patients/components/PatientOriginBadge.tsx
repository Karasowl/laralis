'use client'

import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import type { ListedPatient } from '@/hooks/use-patients'
import { resolveAcquisitionType } from '@/lib/patients/acquisition'
import { cn } from '@/lib/utils'

/** Origin of a patient: its detail when there is one, otherwise the type */
export function PatientOriginBadge({ patient, className = '' }: { patient: ListedPatient; className?: string }) {
  const t = useTranslations('patients.acquisition')
  const type = resolveAcquisitionType(patient)

  const label = () => {
    switch (type) {
      case 'campaign':
        return patient.campaign?.name || t('campaigns')
      case 'referral':
        return patient.referred_by
          ? t('referred_by', { name: `${patient.referred_by.first_name} ${patient.referred_by.last_name ?? ''}`.trim() })
          : t('referrals')
      case 'organic':
        return patient.platform?.display_name || patient.platform?.name || t('organic')
      case 'direct':
        return t('came_directly')
      default:
        return null
    }
  }

  const text = label()
  if (!text) return <span className="text-xs text-muted-foreground">{t('not_recorded')}</span>
  // Some take two lines, and with the round ends of a badge they would look cut
  return <Badge variant="outline" className={cn('rounded-lg text-left text-xs break-words', className)}>{text}</Badge>
}
