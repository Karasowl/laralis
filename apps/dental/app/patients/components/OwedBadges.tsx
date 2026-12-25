'use client'

import { useTranslations } from 'next-intl'
import { CreditCard } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { getOwedCents } from '@/lib/calc/treatment-payment'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'

const BADGE = 'gap-1 whitespace-nowrap px-1.5 py-0.5 text-xs'

interface OwedBadgesProps {
  /** For what is already done */
  owedCents: number
  /** What is left to pay of the appointments, which is not a debt yet */
  bookedCents: number
}

/** What a patient owes today, and apart from it what the appointments will be */
export function OwedBadges({ owedCents, bookedCents }: OwedBadgesProps) {
  const t = useTranslations('treatments')

  return (
    <>
      {owedCents > 0 && (
        <Badge variant="warning" className={BADGE}>
          <CreditCard className="h-3 w-3" />
          <span>{t('owes', { amount: formatCurrency(owedCents) })}</span>
        </Badge>
      )}
      {bookedCents > 0 && (
        <Badge variant="outline" className={`${BADGE} font-normal text-muted-foreground`}>
          <span>{t('inAppointments', { amount: formatCurrency(bookedCents) })}</span>
        </Badge>
      )}
    </>
  )
}

/** The same under the price of one treatment. Nothing when it is all paid */
export function OwedNote({ doneCents, bookedCents }: ReturnType<typeof getOwedCents>) {
  const t = useTranslations('treatments')
  const isDebt = doneCents > 0
  if (!isDebt && bookedCents <= 0) return null

  return (
    <span className={cn('block text-xs font-medium', isDebt ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground')}>
      {t(isDebt ? 'owes' : 'toCollect', { amount: formatCurrency(isDebt ? doneCents : bookedCents) })}
    </span>
  )
}
