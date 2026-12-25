'use client'

import { useMemo, useRef } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { Calendar, Check, CreditCard, StickyNote } from 'lucide-react'
import { OwedNote } from '@/app/patients/components/OwedBadges'
import { ActionDropdown, createDeleteAction, createEditAction, createRefundAction } from '@/components/ui/ActionDropdown'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { Column } from '@/components/ui/DataTable'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { isOpenPastAppointment } from '@/convex/treatmentList'
import type { Treatment } from '@/hooks/use-treatments'
import { canRefundTreatment, canRegisterTreatmentPayment, getOwedCents } from '@/lib/calc/treatment-payment'
import { isCalendarDate } from '@/lib/calendar/clinic-time'
import { parseLocalDate } from '@/lib/date-utils'
import { formatCurrency } from '@/lib/money'
import { cn, getLocalDateISO } from '@/lib/utils'
import { getTreatmentProfit } from '../treatment-profit'
import { StatusMenu } from './StatusMenu'
import { findRowMenus, keepCursor } from './window-helpers'

/** Each one is missing when this person may not do it */
interface TreatmentActions {
  onEdit?: (treatment: Treatment) => void
  onPay?: (treatment: Treatment) => void
  onRefund?: (treatment: Treatment) => void
  onDelete?: (treatment: Treatment) => void
  onStatusChange?: (treatment: Treatment, status: Treatment['status']) => Promise<unknown>
}

/** Less side space than the shared table, so a laptop shows every column at once */
const CELL = 'lg:px-3'
/** From 1024 the side menu takes the room that the screen gained, so it still shows what a tablet does */
const LAPTOP_CELL = `${CELL} hidden xl:table-cell`

/** Its day already passed and nobody said whether it was done */
export const isUnclosed = (treatment: Treatment) => isOpenPastAppointment({ ...treatment }, getLocalDateISO())

export function useTreatmentColumns({ onEdit, onPay, onRefund, onDelete, onStatusChange }: TreatmentActions) {
  const t = useTranslations()
  const locale = useLocale()

  return useMemo(() => {
    const formatDay = new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })

    const date: Column<Treatment> = {
      key: 'treatment_date',
      label: t('treatments.fields.date'),
      className: CELL,
      render: (_value, treatment) => {
        const day = treatment.treatment_date?.slice(0, 10)
        return (
          <div className="flex items-center justify-end gap-2 md:justify-start">
            <Calendar className="h-4 w-4 flex-shrink-0 text-muted-foreground md:hidden 2xl:block" />
            <div className="flex flex-col whitespace-nowrap">
              {/* One date saved wrong used to leave the whole list blank */}
              <span>{isCalendarDate(day) ? formatDay.format(parseLocalDate(day)) : t('common.notAvailable')}</span>
              {treatment.treatment_time && (
                <span className="text-xs text-muted-foreground">{treatment.treatment_time.slice(0, 5)}</span>
              )}
            </div>
          </div>
        )
      },
    }

    const patient: Column<Treatment> = {
      key: 'patient',
      label: t('treatments.fields.patient'),
      className: CELL,
      render: (_value, { patient }) => patient ? (
        <Link
          href={`/patients/${patient.id}`}
          className="inline-flex min-h-[44px] items-center text-primary transition-colors [overflow-wrap:anywhere] hover:text-primary/80 hover:underline md:min-w-[100px]"
        >
          {`${patient.first_name} ${patient.last_name ?? ''}`.trim()}
        </Link>
      ) : t('common.notAvailable'),
    }

    const service: Column<Treatment> = {
      key: 'service',
      label: t('treatments.fields.service'),
      className: CELL,
      render: (_value, { service }) => (
        <span className="block [overflow-wrap:anywhere] md:min-w-[110px]">
          {service?.name || t('common.notAvailable')}
        </span>
      ),
    }

    const price: Column<Treatment> = {
      key: 'price',
      label: t('treatments.fields.price'),
      className: CELL,
      render: (_value, treatment) => (
        <div className="whitespace-nowrap text-right font-semibold">
          {/* In its own element, or a page translated by the browser would keep the price of before */}
          <span>{formatCurrency(treatment.price_cents || 0)}</span>
          <OwedNote {...getOwedCents(treatment)} />
        </div>
      ),
    }

    const status: Column<Treatment> = {
      key: 'status',
      label: t('treatments.fields.status'),
      className: CELL,
      render: (_value, treatment) => treatment.is_refunded ? (
        <Badge variant="outline" className="whitespace-nowrap border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/30 dark:text-orange-400">
          {t('treatments.states.refunded')}
        </Badge>
      ) : (
        <StatusMenu
          value={treatment.status}
          isUnclosed={isUnclosed(treatment)}
          onChange={onStatusChange && ((next) => onStatusChange(treatment, next))}
        />
      ),
    }

    const notes: Column<Treatment> = {
      key: 'notes',
      label: t('treatments.fields.notes'),
      className: LAPTOP_CELL,
      render: (_value, treatment) => <NotesCell notes={treatment.notes?.trim()} />,
    }

    const minutes: Column<Treatment> = {
      key: 'minutes',
      label: t('fields.duration'),
      // The first one to go when the screen is a little short
      className: `${CELL} hidden min-[1400px]:table-cell`,
      render: (value) => <span className="whitespace-nowrap">{t('services.minutesCount', { count: Number(value) || 0 })}</span>,
    }

    const profit: Column<Treatment> = {
      key: 'profit',
      label: t('treatments.fields.calculatedProfit'),
      // Its title takes two lines, or the state would not fit
      className: `${LAPTOP_CELL} whitespace-normal`,
      render: (_value, treatment) => {
        const profit = getTreatmentProfit(treatment)
        if (!profit) return null
        if (profit.isCostMissing) {
          return <div className="text-right text-xs text-muted-foreground">{t('treatments.noCostRecorded')}</div>
        }
        const { profitCents } = profit
        return (
          <div className={cn(
            'whitespace-nowrap text-right font-semibold',
            profitCents >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
          )}>
            {formatCurrency(profitCents)}
          </div>
        )
      },
    }

    const actions: Column<Treatment> = {
      key: 'actions',
      label: t('common.actions'),
      sortable: false,
      sticky: 'right',
      className: CELL,
      render: (_value, treatment) => (
        <ActionsCell treatment={treatment} {...{ onEdit, onPay, onRefund, onDelete, onStatusChange }} />
      ),
    }

    const lastColumn = onEdit || onPay || onRefund || onDelete ? [actions] : []

    return {
      columns: [date, patient, service, price, status, notes, minutes, profit, ...lastColumn],
      mobileColumns: [date, patient, service, price, notes, status, ...lastColumn],
    }
  }, [locale, onDelete, onEdit, onPay, onRefund, onStatusChange, t])
}

/** What can be done with a treatment. The one whose day passed starts with what is missing: to say that it was done */
function ActionsCell({ treatment, onEdit, onPay, onRefund, onDelete, onStatusChange }: TreatmentActions & { treatment: Treatment }) {
  const t = useTranslations()
  const cell = useRef<HTMLDivElement>(null)
  const pay = onPay && canRegisterTreatmentPayment(treatment) ? () => onPay(treatment) : undefined
  const payLabel = t('treatments.payment.registerPayment')

  /** The same as choosing "completed" in the menu of the state, with its questions about the money */
  const markDone = () => {
    const button = cell.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]') ?? null
    // With a filter on, the change may take this row out of the list
    keepCursor([button, ...findRowMenus(button)])
    void onStatusChange?.(treatment, 'completed')
  }

  const menu = [
    ...(onStatusChange && isUnclosed(treatment) ? [{ icon: <Check className="h-4 w-4" />, label: t('treatments.markDone'), onClick: markDone }] : []),
    ...(onEdit ? [createEditAction(() => onEdit(treatment), t('common.edit'))] : []),
    ...(pay ? [{ icon: <CreditCard className="h-4 w-4" />, label: payLabel, onClick: pay }] : []),
    ...(onRefund && canRefundTreatment(treatment) ? [createRefundAction(() => onRefund(treatment), t('treatments.refund.button'))] : []),
    ...(onDelete ? [createDeleteAction(() => onDelete(treatment), t('common.delete'))] : []),
  ]

  return (
    <div ref={cell} className="flex items-center justify-end gap-1.5">
      {pay && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          // Lower only for who has a mouse: a tablet shows the same table, and is used with the finger
          className="h-11 min-w-[44px] whitespace-nowrap px-3 [@media(pointer:fine)]:h-9"
          aria-label={payLabel}
          title={payLabel}
          onClick={pay}
        >
          <CreditCard className="h-4 w-4" />
          {/* On a laptop the word would push the price and the status out of the screen */}
          <span className="ml-1.5 md:hidden 2xl:inline">{payLabel}</span>
        </Button>
      )}
      {menu.length > 0 && <ActionDropdown triggerLabel={t('common.actions')} actions={menu} />}
    </div>
  )
}

/** Whether there are notes. Touching it shows them in full */
function NotesCell({ notes }: { notes: string | undefined }) {
  const t = useTranslations('treatments')

  if (!notes) return <span className="text-xs text-muted-foreground">{t('noNotes')}</span>

  return (
    <Popover>
      <PopoverTrigger
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md p-1.5 transition-colors hover:bg-muted"
        aria-label={t('fields.notes')}
      >
        <StickyNote className="h-4 w-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)]" side="bottom" collisionPadding={16}>
        <h4 className="mb-1 text-sm font-medium">{t('fields.notes')}</h4>
        <p className="max-h-60 overflow-y-auto whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {notes}
        </p>
      </PopoverContent>
    </Popover>
  )
}
