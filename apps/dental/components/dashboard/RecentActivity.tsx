'use client'

import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { formatDistanceToNow } from 'date-fns'
import { es, enUS } from 'date-fns/locale'
import { User, Package, DollarSign, Calendar, Activity, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLocale, useTranslations } from 'next-intl'
import { useId, useState } from 'react'
import { usePanelCurrency } from './panel/PanelCurrency'
import { TOUCH_BUTTON } from './panel/touch'

export interface ActivityItem {
  id: string
  type: 'treatment' | 'patient' | 'expense' | 'appointment' | 'supply'
  title: string
  description?: string
  amount?: number
  timestamp: Date
  user?: string
}

// The route writes these titles in Spanish, here they follow the language of the screen
const TITLE_KEYS: Record<string, string> = {
  'Tratamiento completado': 'titles.treatmentCompleted',
  'Tratamiento registrado': 'titles.treatmentRegistered',
  'Nuevo paciente': 'titles.newPatient',
  'Gasto registrado': 'titles.expenseRegistered',
}

interface RecentActivityProps {
  activities: ActivityItem[]
  collapsedLimit?: number
  /** Start fully collapsed (show only header) */
  defaultCollapsed?: boolean
}

export function RecentActivity({
  activities,
  collapsedLimit = 2,
  defaultCollapsed = true
}: RecentActivityProps) {
  const [isOpen, setIsOpen] = useState(!defaultCollapsed)
  const [isExpanded, setIsExpanded] = useState(false)
  const contentId = useId()
  const { format } = usePanelCurrency()
  const t = useTranslations('dashboardComponents.recentActivity')
  const locale = useLocale()
  const dateLocale = locale === 'es' ? es : enUS

  const safeFormatDistance = (value: Date | string | number) => {
    try {
      const d = value instanceof Date ? value : new Date(value)
      if (isNaN(d.getTime())) return t('justNow')
      return formatDistanceToNow(d, { addSuffix: true, locale: dateLocale })
    } catch {
      return t('justNow')
    }
  }
  const getActivityIcon = (type: ActivityItem['type']) => {
    switch (type) {
      case 'treatment': return Activity
      case 'patient': return User
      case 'expense': return DollarSign
      case 'appointment': return Calendar
      case 'supply': return Package
      default: return Activity
    }
  }

  const getActivityColor = (type: ActivityItem['type']) => {
    switch (type) {
      case 'treatment': return 'bg-primary/10 text-primary dark:bg-primary/20 backdrop-blur-sm'
      case 'patient': return 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-500 backdrop-blur-sm'
      case 'expense': return 'bg-destructive/10 text-destructive dark:bg-destructive/20 backdrop-blur-sm'
      case 'appointment': return 'bg-sky-100 text-sky-600 dark:bg-sky-500/20 dark:text-sky-400 backdrop-blur-sm'
      case 'supply': return 'bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-500 backdrop-blur-sm'
      default: return 'bg-muted text-muted-foreground backdrop-blur-sm'
    }
  }

  const visibleActivities = isExpanded
    ? activities
    : activities.slice(0, collapsedLimit)

  const hasMore = activities.length > collapsedLimit

  return (
    <Card className="transition-all duration-200 hover:shadow-lg">
      <h2>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={contentId}
          onClick={() => setIsOpen((current) => !current)}
          className="flex w-full items-center justify-between gap-2 rounded-lg p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-6"
        >
          <span className="min-w-0">
            <span className="block text-base font-semibold leading-none tracking-tight">{t('title')}</span>
            <span className="mt-1.5 block text-xs text-muted-foreground">{t('description')}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {activities.length > 0 && (
              <span className="rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">
                {activities.length}
              </span>
            )}
            <ChevronDown
              className={cn(
                "h-4 w-4 text-muted-foreground transition-transform duration-200",
                isOpen && "rotate-180"
              )}
              aria-hidden="true"
            />
          </span>
        </button>
      </h2>
      {isOpen && (
        <CardContent id={contentId} className="p-4 pt-0 sm:p-6 sm:pt-0">
        <div className="space-y-4">
          {activities.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              {t('noActivity')}
            </p>
          ) : (
            visibleActivities.map((activity) => {
              const Icon = getActivityIcon(activity.type)
              const colorClass = getActivityColor(activity.type)

              return (
                <div key={activity.id} className="flex items-start space-x-3 p-2 -mx-2 rounded-lg transition-all duration-200 hover:bg-muted/50 hover:shadow-sm">
                  <div className={`shrink-0 p-2 rounded-lg ${colorClass}`}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 break-words text-sm font-medium">
                        {TITLE_KEYS[activity.title] ? t(TITLE_KEYS[activity.title]) : activity.title}
                      </p>
                      {(activity.amount ?? null) !== null && (
                        <span className="shrink-0 text-sm font-medium tabular-nums">
                          {format(activity.amount!)}
                        </span>
                      )}
                    </div>
                    {activity.description && (
                      <p className="break-words text-xs text-muted-foreground">
                        {activity.description}
                      </p>
                    )}
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span>
                        {safeFormatDistance(activity.timestamp)}
                      </span>
                      {activity.user && (
                        <>
                          <span>•</span>
                          <span>{activity.user}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {hasMore && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-expanded={isExpanded}
            className={cn('mt-3 w-full text-muted-foreground', TOUCH_BUTTON)}
          >
            {isExpanded
              ? t('showLess')
              : t('showMore', { count: activities.length - collapsedLimit })
            }
          </Button>
        )}
      </CardContent>
      )}
    </Card>
  )
}
