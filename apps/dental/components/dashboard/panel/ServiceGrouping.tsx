'use client'

import { useTranslations } from 'next-intl'
import { ChartOptions } from './ChartOptions'

interface ServiceGroupingProps {
  byFamily: boolean
  onChange: (byFamily: boolean) => void
}

export function ServiceGrouping({ byFamily, onChange }: ServiceGroupingProps) {
  const t = useTranslations('dashboardComponents.serviceGrouping')
  return (
    <ChartOptions
      label={t('label')}
      options={[{ value: 'service', label: t('byService') }, { value: 'family', label: t('byFamily') }]}
      value={byFamily ? 'family' : 'service'}
      onChange={(value) => onChange(value === 'family')}
      className="grid-cols-2"
    />
  )
}
