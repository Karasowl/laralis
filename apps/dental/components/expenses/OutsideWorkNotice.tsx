'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Stethoscope } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { usePendingOutsideWork } from '@/hooks/use-outside-work'
import { formatCurrency } from '@/lib/money'
import { OutsideWorkDialog } from './OutsideWorkDialog'

interface OutsideWorkNoticeProps {
  clinicId?: string
  dates: { from?: string; to?: string }
  canCreate: boolean
  /** The panel sends here to see the list */
  startsOpen: boolean
  onSaved: () => void
}

/** Says how much of the lab and the specialists is not in the expenses, and opens the list to write it down */
export function OutsideWorkNotice({ clinicId, dates, canCreate, startsOpen, onSaved }: OutsideWorkNoticeProps) {
  const t = useTranslations('expenses.outsideWork')
  const { items, totalCents, refresh } = usePendingOutsideWork(clinicId, dates)
  /** The ones that it opened with, so an answer of the server does not erase what is being written */
  const [shown, setShown] = useState<typeof items | null>(null)

  const waitsToOpen = useRef(startsOpen)
  useEffect(() => {
    if (!waitsToOpen.current || !canCreate || items.length === 0) return
    waitsToOpen.current = false
    setShown(items)
  }, [canCreate, items])

  return (
    <>
      {items.length > 0 && (
        <Alert className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          <Stethoscope className="h-5 w-5" />
          <AlertTitle className="leading-snug">{t('noticeTitle', { amount: formatCurrency(totalCents) })}</AlertTitle>
          <AlertDescription>
            <p>{t('noticeHint', { count: items.length })}</p>
            {canCreate && (
              <Button variant="outline" className="mt-3 min-h-11 text-foreground" onClick={() => setShown(items)}>
                {t('open')}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
      <OutsideWorkDialog
        clinicId={clinicId}
        items={shown}
        onClose={() => setShown(null)}
        onSaved={() => { void refresh(); onSaved() }}
      />
    </>
  )
}
