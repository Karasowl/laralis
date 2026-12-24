'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  Archive,
  Building2,
  Calendar,
  CalendarCheck,
  ChevronRight,
  Mail,
  PackageOpen,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { AppLayout } from '@/components/layouts/AppLayout'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/skeleton'
import { usePermissions } from '@/hooks/use-permissions'
import type { Permission } from '@/lib/permissions/types'

interface Item {
  id: string
  icon: LucideIcon
  color: string
  /** Any of these is enough to open it. Without them it is for everybody. */
  needs?: Permission[]
}

const GROUPS: Array<{ id: string; items: Item[] }> = [
  {
    id: 'personal',
    items: [
      { id: 'account', icon: UserCog, color: 'text-sky-600' },
      { id: 'preferences', icon: SlidersHorizontal, color: 'text-violet-600' },
      { id: 'security', icon: ShieldCheck, color: 'text-emerald-600' },
    ],
  },
  {
    id: 'organization',
    items: [
      { id: 'workspaces', icon: Building2, color: 'text-primary' },
      { id: 'team', icon: Users, color: 'text-indigo-600', needs: ['team.view'] },
    ],
  },
  {
    id: 'integrations',
    items: [
      { id: 'booking', icon: CalendarCheck, color: 'text-emerald-600', needs: ['settings.view'] },
      { id: 'notifications', icon: Mail, color: 'text-amber-600', needs: ['settings.view'] },
      { id: 'calendar', icon: Calendar, color: 'text-blue-600', needs: ['settings.view'] },
    ],
  },
  {
    id: 'maintenance',
    items: [
      { id: 'snapshots', icon: Archive, color: 'text-teal-600', needs: ['export_import.export', 'export_import.import'] },
      { id: 'export-import', icon: PackageOpen, color: 'text-purple-600', needs: ['export_import.export', 'export_import.import'] },
      { id: 'reset', icon: RefreshCw, color: 'text-destructive' },
    ],
  },
]

export default function SettingsPage() {
  const t = useTranslations('settings.hub')
  const { canAny, loading } = usePermissions()

  return (
    <AppLayout>
      <div className="mx-auto max-w-[1600px] space-y-6 p-4 lg:p-8">
        <PageHeader title={t('title')} subtitle={t('subtitle')} />
        <div className="space-y-8">
          {GROUPS.map((group) => {
            const items = group.items.filter(({ needs }) => !needs || loading || canAny(needs))
            if (items.length === 0) return null
            return (
              <section key={group.id} className="space-y-4" aria-labelledby={`settings-${group.id}`}>
                <h2 id={`settings-${group.id}`} className="text-lg font-semibold">
                  {t(`groups.${group.id}`)}
                </h2>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {items.map(({ id, icon: Icon, color, needs }) =>
                    loading && needs ? (
                      <Skeleton key={id} className="h-32 rounded-lg" />
                    ) : (
                      <Link
                        key={id}
                        href={`/settings/${id}`}
                        className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        <Card className="group h-full transition-all duration-200 hover:shadow-lg">
                          <CardContent className="flex items-start gap-3 p-4 sm:p-6">
                            <span className="rounded-lg bg-muted p-2">
                              <Icon className={`h-5 w-5 ${color}`} aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1 space-y-2">
                              <span className="block text-lg font-semibold leading-9">{t(`items.${id}.title`)}</span>
                              <span className="block text-sm text-muted-foreground">{t(`items.${id}.description`)}</span>
                            </span>
                            <ChevronRight
                              className="mt-2 h-5 w-5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                              aria-hidden
                            />
                          </CardContent>
                        </Card>
                      </Link>
                    )
                  )}
                </div>
              </section>
            )
          })}
        </div>
      </div>
    </AppLayout>
  )
}
