'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Building, Package, RefreshCw } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/EmptyState'
import { cn } from '@/lib/utils'
import { NOTE_TONES, TEXT_TONES } from './tones'
import { TOUCH_BUTTON } from './touch'

/** Numbers that could not load. It never leaves a zero in their place. */
export function PanelError({ onRetry, className }: { onRetry: () => void; className?: string }) {
  const t = useTranslations('dashboard')
  const tPanel = useTranslations('dashboardComponents.panel')

  return (
    <Alert variant="destructive" className={cn(TEXT_TONES.bad, className)}>
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      <AlertTitle>{tPanel('loadError')}</AlertTitle>
      <AlertDescription className="space-y-3">
        <p>{tPanel('loadErrorHelp')}</p>
        <Button variant="outline" size="sm" className={cn(TOUCH_BUTTON, 'text-foreground')} onClick={onRetry}>
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('retry')}
        </Button>
      </AlertDescription>
    </Alert>
  )
}

/** The person can use the app, but not these numbers. */
export function PanelDenied() {
  const t = useTranslations('permissions.denied')

  return (
    <Alert variant="destructive" className={TEXT_TONES.bad}>
      <AlertTitle>{t('title')}</AlertTitle>
      <AlertDescription>{t('description')}</AlertDescription>
    </Alert>
  )
}

/** The workspace has no clinic, so there is nothing to wait for. */
export function NoClinics() {
  const t = useTranslations('dashboardComponents.panel')

  return (
    <Card>
      <EmptyState
        className="px-4 py-12"
        icon={<Building aria-hidden="true" />}
        title={t('noClinics')}
        description={t('noClinicsHelp')}
        action={
          <Button asChild>
            <Link href="/settings/workspaces#clinics-section">{t('goToClinics')}</Link>
          </Button>
        }
      />
    </Card>
  )
}

export interface LowSupply {
  name: string
  stock: number
}

export function LowStockNotice({ count, only }: { count: number; only?: LowSupply | null }) {
  const t = useTranslations('dashboardComponents.lowStock')
  const named = only?.name ? t(only.stock > 0 ? 'oneLow' : 'oneOut', { name: only.name, count: only.stock }) : null

  return (
    <div
      role="status"
      className={cn('flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border p-4', NOTE_TONES.warning)}
    >
      <Package className="h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-medium">{t('title')}</p>
        <p className="text-sm">{named ?? t('message', { count })}</p>
      </div>
      <Button asChild variant="outline" size="sm" className={cn(TOUCH_BUTTON, 'text-foreground')}>
        <Link href="/supplies?filter=low-stock">{t('action')}</Link>
      </Button>
    </div>
  )
}
