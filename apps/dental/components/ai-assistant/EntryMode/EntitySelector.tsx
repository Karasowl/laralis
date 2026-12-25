'use client'

/** Records Lara can create. Each person sees only the ones they may save */
import { useTranslations } from 'next-intl'
import {
  Activity,
  Briefcase,
  Building,
  Calculator,
  Clock,
  FolderOpen,
  Globe,
  Megaphone,
  Package,
  Receipt,
  User,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { getEntityPermission, type EntityType } from '@/lib/ai/contexts/EntityContextBuilder'
import type { Permission } from '@/lib/permissions'

/** A workspace needs its first clinic and the initial setup, so it is not created from here */
const GROUPS: Array<{ key: string; entities: Array<[EntityType, LucideIcon]> }> = [
  {
    key: 'common',
    entities: [['patient', User], ['treatment', Activity], ['expense', Receipt], ['service', Briefcase], ['supply', Package]],
  },
  { key: 'operations', entities: [['asset', Wrench], ['fixedCost', Calculator], ['timeSetting', Clock]] },
  { key: 'marketing', entities: [['campaign', Megaphone], ['platform', Globe], ['patientSource', User]] },
  { key: 'config', entities: [['category', FolderOpen], ['clinic', Building]] },
]

interface EntitySelectorProps {
  can: (permission: Permission) => boolean
  onSelect: (entity: EntityType) => void
}

export function EntitySelector({ can, onSelect }: EntitySelectorProps) {
  const t = useTranslations('aiAssistant')
  // The price of a service is always asked here. Who may not set prices creates it in its screen, with the proposed one
  const canSave = (id: EntityType) => can(getEntityPermission(id)) && (id !== 'service' || can('services.set_prices'))
  const groups = GROUPS.map(({ key, entities }) => ({
    key,
    entities: entities.filter(([id]) => canSave(id)),
  })).filter(({ entities }) => entities.length > 0)

  return (
    <div className="space-y-6" data-testid="lara-entry-entity-selector">
      <h3 className="text-lg font-semibold">{t('entry.selectEntity')}</h3>
      {groups.length === 0 && <p className="text-sm text-muted-foreground">{t('entry.nothingAllowed')}</p>}

      {groups.map(({ key, entities }) => (
        <section key={key} className="space-y-3">
          <h4 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">{t(`categories.${key}`)}</h4>
          <div className="grid gap-2">
            {entities.map(([id, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => onSelect(id)}
                data-testid={`lara-entry-entity-${id}`}
                className="flex items-center gap-4 rounded-lg border p-3 text-left transition-all hover:border-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:bg-primary/20"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-white">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 break-words text-sm font-medium">{t(`entities.${id}`)}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
