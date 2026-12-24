'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { AlertTriangle, CheckCircle, ExternalLink, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isOnlineRequest, type ConflictDetail } from '@/lib/calendar/conflict-detection'
import type { RequestCheck } from '@/lib/calendar/pending-request'
import { useAllowed } from '@/lib/patients/use-allowed'
import type { Permission } from '@/lib/permissions/types'
import { cn } from '@/lib/utils'

interface RequestWarningsProps {
  /** Null until it is known */
  check: RequestCheck | null
  failed: boolean
  isRetrying: boolean
  onRetry: () => void
}

/** Whether the hour is still free, who has it when it is not, and whether the profit will be right */
export function RequestWarnings({ check, failed, isRetrying, onRetry }: RequestWarningsProps) {
  const t = useTranslations()
  const tc = useTranslations('treatments.calendar.requests.check')

  if (failed) {
    return (
      <Warning>
        <p>{tc('failed')}</p>
        <Button variant="outline" size="sm" aria-disabled={isRetrying} onClick={() => !isRetrying && onRetry()}>
          {isRetrying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          <span>{t('connection.retry')}</span>
        </Button>
      </Warning>
    )
  }
  if (!check) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="h-4 w-4 shrink-0 animate-spin" />
        {tc('running')}
      </p>
    )
  }

  const appointments = check.conflicts.filter(({ appointmentId }) => !isOnlineRequest(appointmentId))
  const requests = check.conflicts.filter(({ appointmentId }) => isOnlineRequest(appointmentId))

  return (
    <>
      {appointments.length > 0 && (
        <Warning isProblem>
          <p className="font-medium">{tc('taken')}</p>
          <ConflictList conflicts={appointments} />
          <p>{tc('takenHelp')}</p>
        </Warning>
      )}
      {requests.length > 0 && (
        <Warning>
          <p className="font-medium">{tc('asked')}</p>
          <ConflictList conflicts={requests} />
          <p>{tc('askedHelp')}</p>
        </Warning>
      )}
      {check.conflicts.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CheckCircle aria-hidden className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          {tc('free')}
        </p>
      )}
      {check.costs_missing && appointments.length === 0 && <MissingCosts />}
    </>
  )
}

const COST_SCREENS: Array<{ href: string; title: string; permission: Permission }> = [
  { href: '/time', title: 'time.title', permission: 'settings.view' },
  { href: '/fixed-costs', title: 'fixedCosts.title', permission: 'fixed_costs.view' },
]

/** It can be confirmed anyway. The screens open in another tab, and coming back looks at the costs again */
function MissingCosts() {
  const t = useTranslations()
  const isAllowed = useAllowed()
  const screens = COST_SCREENS.filter(({ permission }) => isAllowed(permission))

  return (
    <Warning>
      <p className="font-medium">{t('treatments.calendar.requests.check.costs')}</p>
      <p>{t('treatments.calendar.requests.check.costsHelp')}</p>
      {screens.length > 0 && (
        <p className="flex flex-wrap gap-x-4">
          {screens.map(({ href, title }) => (
            <Link key={href} href={href} target="_blank" className="inline-flex min-h-[44px] items-center gap-1 underline underline-offset-4">
              {t(title)}
              <ExternalLink aria-hidden className="h-3.5 w-3.5" />
            </Link>
          ))}
        </p>
      )}
    </Warning>
  )
}

export function Warning({ isProblem, children }: { isProblem?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-lg border p-3 text-sm',
        isProblem
          ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200'
          : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200'
      )}
    >
      <AlertTriangle aria-hidden className={cn('mt-0.5 h-4 w-4 shrink-0', isProblem ? 'text-red-500' : 'text-amber-600 dark:text-amber-400')} />
      <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">{children}</div>
    </div>
  )
}

function ConflictList({ conflicts }: { conflicts: ConflictDetail[] }) {
  const t = useTranslations()

  return (
    <ul className="space-y-0.5">
      {conflicts.map(({ appointmentId, startTime, patientName, serviceName }) => (
        <li key={appointmentId}>
          {startTime.slice(0, 5)} {patientName || t('treatments.errors.anotherPatient')}
          {serviceName && ` (${serviceName})`}
        </li>
      ))}
    </ul>
  )
}
