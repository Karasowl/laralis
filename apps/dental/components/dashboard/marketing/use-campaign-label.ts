import { useTranslations } from 'next-intl'
import type { CampaignOption } from '@/lib/types/campaign-spend'

const STATUS = { inactive: 'paused', archived: 'completed' } as const

/** The name of a campaign with its platform, which tells apart two with the same name, and its state unless it is running. */
export function useCampaignLabel() {
  const t = useTranslations('dashboardComponents.marketingROI')
  return (campaign?: CampaignOption) => {
    if (!campaign) return ''
    const { name, platform_name, status } = campaign
    const details = [platform_name, status !== 'active' && t(`status.${STATUS[status]}`)].filter(Boolean).join(', ')
    return details ? `${name} (${details})` : name
  }
}
