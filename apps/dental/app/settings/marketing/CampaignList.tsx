'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Archive, Edit, Megaphone, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { ActionDropdown, type ActionItem } from '@/components/ui/ActionDropdown'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DataTable, type Column } from '@/components/ui/DataTable'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/skeleton'
import { SmartFilters, type FilterConfig, type FilterValues } from '@/components/ui/smart-filters'
import type { Platform } from './PlatformList'

export interface Campaign {
  id: string
  name: string
  is_active?: boolean
  is_archived?: boolean
  start_date?: string | null
  created_at?: string | null
  patients_count: number
  platform_id?: string | null
  platform_name?: string | null
}

const statusOf = (campaign: Campaign) =>
  campaign.is_archived ? 'archived' : campaign.is_active === false ? 'inactive' : 'active'

/** The day it started or, when nobody wrote it, the day it was added, in the time of the person. */
function startDay(campaign: Campaign) {
  if (campaign.start_date) return campaign.start_date.slice(0, 10)
  const added = campaign.created_at ? new Date(campaign.created_at) : null
  if (!added) return ''
  return [added.getFullYear(), added.getMonth() + 1, added.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

export function filterCampaigns(campaigns: Campaign[], filters: FilterValues): Campaign[] {
  const statuses: string[] = filters.status ?? []
  const platformIds: string[] = filters.platform_id ?? []
  const { from: firstDay, to: lastDay } = filters.start_date ?? {}
  const { from: least, to: most } = filters.patients_count ?? {}
  return campaigns.filter((campaign) => {
    if (statuses.length > 0 && !statuses.includes(statusOf(campaign))) return false
    if (platformIds.length > 0 && !platformIds.includes(campaign.platform_id ?? '')) return false
    const day = startDay(campaign)
    if (firstDay && day < firstDay) return false
    if (lastDay && day > lastDay) return false
    if (least && campaign.patients_count < Number(least)) return false
    return !(most && campaign.patients_count > Number(most))
  })
}

interface CampaignListProps {
  campaigns: Campaign[] | null
  /** Where the clinic can advertise. A campaign always belongs to one of them. */
  platforms: Platform[]
  /** Each action appears only when the person may do it. */
  onAdd?: () => void
  onEdit?: (campaign: Campaign) => void
  onArchive?: (campaign: Campaign) => void
  onDelete?: (campaign: Campaign) => void
}

export function CampaignList({ campaigns, platforms, onAdd, onEdit, onArchive, onDelete }: CampaignListProps) {
  const t = useTranslations('settings.marketing')
  const tCommon = useTranslations('common')
  const [filters, setFilters] = useState<FilterValues>({})
  const shown = useMemo(() => filterCampaigns(campaigns ?? [], filters), [campaigns, filters])
  const live = (campaigns ?? []).filter((campaign) => statusOf(campaign) === 'active').length

  const filterConfigs: FilterConfig[] = [
    {
      key: 'status',
      label: t('filters.status'),
      type: 'multi-select',
      options: ['active', 'inactive', 'archived'].map((status) => ({ value: status, label: t(status) })),
    },
    {
      key: 'platform_id',
      label: t('filters.platform'),
      type: 'multi-select',
      options: platforms.map(({ id, display_name: label }) => ({ value: id, label })),
    },
    { key: 'start_date', label: t('filters.dateRange'), type: 'date-range' },
    { key: 'patients_count', label: t('filters.patientsRange'), type: 'number-range' },
  ]

  const actionsOf = (campaign: Campaign) => {
    const actions: ActionItem[] = []
    if (onEdit && !campaign.is_archived) {
      actions.push({ label: tCommon('edit'), icon: <Edit className="h-4 w-4" />, onClick: () => onEdit(campaign) })
    }
    if (onArchive) {
      actions.push({
        label: t(campaign.is_archived ? 'restore' : 'archive'),
        icon: campaign.is_archived ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />,
        onClick: () => onArchive(campaign),
      })
    }
    if (onDelete) {
      actions.push({
        label: tCommon('delete'),
        icon: <Trash2 className="h-4 w-4" />,
        onClick: () => onDelete(campaign),
        variant: 'destructive',
        separator: true,
      })
    }
    return actions
  }

  const name: Column<Campaign> = {
    key: 'name',
    label: t('campaignName'),
    sortable: true,
    render: (_value, campaign) => (
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className={campaign.is_archived ? 'break-words text-muted-foreground line-through' : 'break-words font-medium'}>
            {campaign.name}
          </span>
          {statusOf(campaign) !== 'active' && (
            <Badge variant="outline" className="text-xs">
              {t(statusOf(campaign))}
            </Badge>
          )}
        </div>
        <span className="block break-words text-xs text-muted-foreground md:hidden">
          {campaign.platform_name && <>{campaign.platform_name}<br /></>}
          {t('patientsCount', { count: campaign.patients_count })}
        </span>
      </div>
    ),
  }
  const platform: Column<Campaign> = { key: 'platform_name', label: t('filters.platform'), sortable: true }
  const patients: Column<Campaign> = { key: 'patients_count', label: t('patientsTitle'), sortable: true }
  const actions: Column<Campaign> = {
    key: 'actions',
    label: '',
    render: (_value, campaign) => (
      <div className="md:flex md:justify-end">
        <ActionDropdown actions={actionsOf(campaign)} triggerLabel={t('optionsFor', { name: campaign.name })} />
      </div>
    ),
  }
  const withActions = Boolean(onEdit || onArchive || onDelete)

  return (
    <Card className="p-4 sm:p-6">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">{t('campaignsTitle')}</h2>
          <p className="mt-1 break-words text-sm text-muted-foreground">
            {campaigns && t('campaignsSummary', { count: live })}
          </p>
        </div>
        {onAdd && (
          <Button onClick={onAdd} className="shrink-0 px-4">
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            {t('addCampaign')}
          </Button>
        )}
      </div>

      {!campaigns ? (
        <div className="space-y-2">
          {[1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-16" />
          ))}
        </div>
      ) : campaigns.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-8 w-8" />}
          title={t('noCampaigns')}
          description={t(platforms.length > 0 ? 'noCampaignsDescription' : 'noCampaignsNoPlatform')}
        />
      ) : (
        <div className="space-y-4">
          <SmartFilters filters={filterConfigs} values={filters} onChange={setFilters} />
          <DataTable
            columns={withActions ? [name, platform, patients, actions] : [name, platform, patients]}
            mobileColumns={withActions ? [name, actions] : [name]}
            data={shown}
            searchKey="name"
            searchPlaceholder={t('searchCampaigns')}
            showCount
            countLabel={t('campaignsCount')}
            emptyMessage={t('noCampaignsMatch')}
            emptyState={{ title: t('noCampaignsMatch') }}
          />
        </div>
      )}
    </Card>
  )
}
