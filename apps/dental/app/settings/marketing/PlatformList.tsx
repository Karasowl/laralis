'use client'

import { useTranslations } from 'next-intl'
import { Edit, Megaphone, Plus, Trash2 } from 'lucide-react'
import { ActionDropdown } from '@/components/ui/ActionDropdown'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/skeleton'

export interface Platform {
  id: string
  display_name: string
  /** The ones without a clinic belong to the system: nobody can change them. */
  clinic_id?: string | null
}

interface PlatformListProps {
  platforms: Platform[] | null
  /** Each action appears only when the person may do it. */
  onAdd?: () => void
  onEdit?: (platform: Platform) => void
  onDelete?: (platform: Platform) => void
}

export function PlatformList({ platforms, onAdd, onEdit, onDelete }: PlatformListProps) {
  const t = useTranslations('settings.marketing')
  const tCommon = useTranslations('common')

  const actionsOf = (platform: Platform) =>
    platform.clinic_id
      ? [
          ...(onEdit
            ? [{ label: tCommon('edit'), icon: <Edit className="h-4 w-4" />, onClick: () => onEdit(platform) }]
            : []),
          ...(onDelete
            ? [
                {
                  label: tCommon('delete'),
                  icon: <Trash2 className="h-4 w-4" />,
                  onClick: () => onDelete(platform),
                  variant: 'destructive' as const,
                  separator: true,
                },
              ]
            : []),
        ]
      : []

  return (
    <Card className="p-4 sm:p-6">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t('platformsTitle')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t('platformsSubtitle')}</p>
        </div>
        {onAdd && (
          <Button size="icon" onClick={onAdd} title={t('addPlatform')} aria-label={t('addPlatform')} className="shrink-0">
            <Plus className="h-4 w-4" />
          </Button>
        )}
      </div>

      {!platforms ? (
        <div className="space-y-2">
          {[1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-16 rounded-lg" />
          ))}
        </div>
      ) : platforms.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-8 w-8" />}
          title={t('noPlatforms')}
          description={t('noPlatformsDescription')}
        />
      ) : (
        <ul className="space-y-2">
          {platforms.map((platform) => {
            const actions = actionsOf(platform)
            return (
              <li key={platform.id} className="flex items-center gap-3 rounded-lg border border-border p-4">
                <span className="rounded-lg bg-primary/10 p-2">
                  <Megaphone className="h-5 w-5 text-primary" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 break-words font-medium">{platform.display_name}</span>
                {actions.length > 0 && (
                  <ActionDropdown actions={actions} triggerLabel={t('optionsFor', { name: platform.display_name })} />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
