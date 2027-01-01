'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { CalendarClock, Stethoscope, Wallet, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import { dayBefore } from '@/lib/calc/period'
import { estimateCompleteProfitCents } from '@/lib/calc/profit'
import { toClinicDateISO } from '@/lib/date-utils'
import { cn } from '@/lib/utils'
import { FitAmount } from './panel/FitAmount'
import { HelpTip } from './panel/HelpTip'
import { usePanelCurrency } from './panel/PanelCurrency'
import type { PeriodRange } from './panel/panel-period'
import { NOTE_TONES, TEXT_TONES } from './panel/tones'
import { TOUCH_BUTTON } from './panel/touch'

interface EarningsCardProps {
  data: ProfitAnalysisData
  range: PeriodRange
  /** Where the person can go to complete the number. */
  canOpen: { treatments: boolean; expenses: boolean }
}

function MissingPiece({ icon: Icon, title, children, link }: {
  icon: LucideIcon
  title: string
  children: ReactNode
  link: { href: string; label: string } | null
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium">{title}</p>
        <div className="text-sm">{children}</div>
      </div>
      {link && (
        <Button asChild variant="outline" size="sm" className={cn(TOUCH_BUTTON, 'text-foreground')}>
          <Link href={link.href}>{link.label}</Link>
        </Button>
      )}
    </li>
  )
}

/** How much the clinic earned, and what still has to be written down for that number to be complete. */
export function EarningsCard({ data, range, canOpen }: EarningsCardProps) {
  const t = useTranslations('dashboardComponents.earnings')
  const { format } = usePanelCurrency()

  const { revenue_cents: collected, costs, profits, open_appointments: open, outside_work: outside } = data
  const profit = profits.real_profit_cents
  const hasMovement = collected !== 0 || costs.expenses_cents !== 0 || outside.missing_cents !== 0
  // Only the appointments that went by are counted, so the list ends yesterday
  const yesterday = dayBefore(toClinicDateISO())
  const lastOpenDay = range.to < yesterday ? range.to : yesterday
  const missing = outside.missing_cents
  const isIncomplete = open.count > 0 || missing > 0
  const title = t(isIncomplete ? 'estimated' : 'title')
  const complete = estimateCompleteProfitCents(profit, {
    collectedCents: open.collected_cents,
    outsideCents: open.outside_cents,
  })

  return (
    <Card>
      <CardContent className="space-y-4 p-4 sm:p-6">
        <div>
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <h2 className="text-base font-semibold sm:text-lg">{title}</h2>
            <HelpTip label={title}>{t('help')}</HelpTip>
          </div>
          <p className={cn('mt-2 text-3xl font-bold tabular-nums sm:text-4xl', profit < 0 ? TEXT_TONES.bad : hasMovement && TEXT_TONES.good)}>
            <FitAmount amount={format(profit)} />
          </p>
          <p className="mt-1 text-sm text-muted-foreground sm:text-base">
            {!hasMovement
              ? t('noMovement')
              : t(missing > 0 ? 'sentenceWithOutside' : 'sentence', {
                collected: format(collected), spent: format(costs.expenses_cents), outside: format(missing),
              })}
            {collected > 0 && ` ${profit >= 0
              ? t('keptOfHundred', { kept: format(Math.round((profit / collected) * 10_000)), hundred: format(10_000) })
              : t('spentMore')}`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{t('byTreatmentDate')}</p>
        </div>

        {isIncomplete && (
          <section className={cn('rounded-lg border px-4 pb-4 pt-3', NOTE_TONES.warning)}>
            {/* What nobody wrote down is already out of the number, and only an open appointment can move it */}
            <h3 className="font-semibold">{t(open.count > 0 ? 'missing.title' : 'missing.toWrite')}</h3>
            <ul className="divide-y divide-amber-200 dark:divide-amber-900">
              {open.count > 0 && (
                <MissingPiece
                  icon={CalendarClock}
                  title={t('missing.open.title', { count: open.count })}
                  link={canOpen.treatments ? {
                    href: `/treatments?status=pending&from=${range.from}&to=${lastOpenDay}`,
                    label: t('missing.open.action'),
                  } : null}
                >
                  {open.collected_cents > 0
                    ? t('missing.open.paid', { amount: format(open.collected_cents) })
                    : t('missing.open.unpaid')}
                  {open.outside_cents > 0 && (
                    <p>{t('missing.open.deduction', { amount: format(open.outside_cents) })}</p>
                  )}
                </MissingPiece>
              )}
              {missing > 0 && (
                <MissingPiece
                  icon={Stethoscope}
                  title={t('missing.outside.title', { amount: format(missing) })}
                  link={canOpen.expenses ? {
                      href: `/expenses?from=${range.from}&to=${range.to}&pending=outside`,
                      label: t('missing.outside.action'),
                    } : null}
                >
                  <p>{t('missing.outside.detail')}</p>
                  <details className="mt-1">
                    <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4 [@media(pointer:fine)]:min-h-0">
                      {t('missing.outside.list')}
                    </summary>
                    <ul className="mt-1 space-y-1">
                      {outside.works.map((work) => (
                        <li key={work.name} className="flex justify-between gap-4">
                          <span className="min-w-0 break-words">{t('missing.outside.work', { name: work.name, count: work.count })}</span>
                          <span className="shrink-0 tabular-nums">{format(work.cents)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </MissingPiece>
              )}
            </ul>
            {complete !== profit && (
              <p className="border-t border-amber-200 pt-3 dark:border-amber-900">
                {t('missing.estimate')} <strong className="tabular-nums">{format(complete)}</strong>
              </p>
            )}
          </section>
        )}
      </CardContent>
    </Card>
  )
}
