'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { ListNotUpdated } from '@/app/treatments/components/PickerField'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatCurrency } from '@/lib/money'
import type { PatientCreditMovement } from '@/lib/patients/patient-credit'
import { useAllowed } from '@/lib/patients/use-allowed'
import type { usePatientCredit } from '@/lib/patients/use-patient-credit'
import { cn, getLocalDateISO } from '@/lib/utils'
import { usePatientDate } from '../use-patient-date'
import { GiveBackDialog } from './GiveBackDialog'

interface PatientCreditProps {
  credit: ReturnType<typeof usePatientCredit>
  className?: string
}

/** What the patient has in favor and how it got there. Nothing at all when they never had any */
export function PatientCredit({ credit, className }: PatientCreditProps) {
  const t = useTranslations('patients.credit')
  const isAllowed = useAllowed()
  const [isGivingBack, setIsGivingBack] = useState(false)
  const { balanceCents, movements, failed, refresh, giveBack } = credit

  if (failed) return <ListNotUpdated message={t('loadFailed')} onRetry={() => void refresh()} />
  if (movements.length === 0) return null

  return (
    <Card className={cn('p-4 sm:p-6', className)} data-testid="patient-credit">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t('title')}</h2>
          <p className="text-2xl font-semibold text-emerald-700 dark:text-emerald-400">{formatCurrency(balanceCents)}</p>
        </div>
        {balanceCents > 0 && isAllowed('treatments.mark_paid') && (
          <Button variant="outline" onClick={() => setIsGivingBack(true)}>{t('giveBack')}</Button>
        )}
      </div>
      {balanceCents > 0 && <p className="mt-1 text-sm text-muted-foreground">{t('help')}</p>}

      <ul className="mt-4 divide-y border-t">
        {movements.map((movement) => <Movement key={movement.id} movement={movement} />)}
      </ul>

      <GiveBackDialog
        open={isGivingBack}
        onClose={() => setIsGivingBack(false)}
        balanceCents={balanceCents}
        onGiveBack={giveBack}
      />
    </Card>
  )
}

function Movement({ movement }: { movement: PatientCreditMovement }) {
  const t = useTranslations('patients.credit')
  const formatDay = usePatientDate()
  const { amount_cents: cents, kind, note, created_at: at, treatment } = movement
  const isIn = cents > 0
  const treatmentName = treatment && [treatment.service, formatDay(treatment.date, 'short')].filter(Boolean).join(', ')

  return (
    <li className="flex items-start justify-between gap-3 py-3 text-sm">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="font-medium">{t(`kinds.${kind}`)}</p>
        {treatmentName && <p className="text-muted-foreground">{treatmentName}</p>}
        {note && <p className="text-muted-foreground">{note}</p>}
      </div>
      <div className="flex-shrink-0 text-right">
        <p className={cn('font-semibold tabular-nums', isIn && 'text-emerald-700 dark:text-emerald-400')}>
          {`${isIn ? '+' : ''}${formatCurrency(cents)}`}
        </p>
        <p className="text-xs text-muted-foreground">{formatDay(getLocalDateISO(at), 'short')}</p>
      </div>
    </li>
  )
}
