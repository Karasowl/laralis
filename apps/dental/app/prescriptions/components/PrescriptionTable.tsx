'use client'

import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Download, Eye, FileText, MoreHorizontal, Pencil, XCircle } from 'lucide-react'
import { ListSearch } from '@/app/treatments/components/ListSearch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DataTable, type Column } from '@/components/ui/DataTable'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Prescription } from '@/lib/types'
import {
  canEditPrescription,
  formatDay,
  hasFilters,
  searchPrescriptions,
  toPrescriptionRows,
  type PrescriptionFilterValues,
  type PrescriptionRow,
} from '../prescription-list'

/** The ones that are missing are not offered */
interface PrescriptionActions {
  onView: (prescription: Prescription) => void
  onEdit?: (prescription: Prescription) => void
  onCancel?: (prescription: Prescription) => void
  onDownloadPDF?: (prescription: Prescription) => void
  isDownloading: boolean
}

interface PrescriptionTableProps extends PrescriptionActions {
  prescriptions: Prescription[]
  loading: boolean
  /** Some are left out by them, so an empty list does not mean there are none */
  filters: PrescriptionFilterValues
  search: string
  /** The last one that was created here. The list goes back to its first page to show it */
  newestId?: string
  onSearch: (search: string) => void
}

const STATUS_BADGE = {
  active: 'default',
  dispensed: 'secondary',
  expired: 'outline',
  cancelled: 'destructive',
} as const

/** Less side space than the shared table, so a laptop shows every column at once */
const CELL = 'lg:px-3'

const NONE: PrescriptionRow[] = []

export function PrescriptionTable({
  prescriptions,
  loading,
  filters,
  search,
  newestId,
  onSearch,
  ...actions
}: PrescriptionTableProps) {
  const t = useTranslations('prescriptions')
  const tCommon = useTranslations('common')
  const locale = useLocale()
  const rows = useMemo(() => toPrescriptionRows(prescriptions), [prescriptions])
  const found = useMemo(() => searchPrescriptions(rows, search), [rows, search])

  // The shared table keeps its page, and what another search finds would open by its end. Without rows for
  // a moment, which nobody sees, it goes back to the first page and keeps the order that the person chose
  const listKey = JSON.stringify([filters, search, newestId])
  const [shownKey, setShownKey] = useState(listKey)
  useLayoutEffect(() => setShownKey(listKey), [listKey])

  const number: Column<PrescriptionRow> = {
    key: 'prescription_number',
    label: t('fields.number'),
    className: CELL,
    render: (value) => <span className="whitespace-nowrap font-mono text-sm">{value}</span>,
  }
  const date: Column<PrescriptionRow> = {
    key: 'prescription_date',
    label: t('fields.date'),
    className: CELL,
    render: (value) => <span className="whitespace-nowrap">{formatDay(value, locale) ?? tCommon('notAvailable')}</span>,
  }
  const patient: Column<PrescriptionRow> = {
    key: 'patientSort',
    label: t('fields.patient'),
    className: CELL,
    render: (_value, row) => (
      <div className="[overflow-wrap:anywhere] md:min-w-[110px]">
        <div className="font-medium">{row.patientName || tCommon('notAvailable')}</div>
        {row.patient?.phone && <div className="text-xs text-muted-foreground">{row.patient.phone}</div>}
      </div>
    ),
  }
  const prescriber: Column<PrescriptionRow> = {
    key: 'prescriber_name',
    label: t('fields.prescriber'),
    // Without room for all of them, the status and the menu matter more
    className: `hidden xl:table-cell ${CELL}`,
    render: (value) => <span className="block [overflow-wrap:anywhere] md:min-w-[90px]">{value}</span>,
  }
  const medications: Column<PrescriptionRow> = {
    key: 'medicationCount',
    label: t('fields.medications_count'),
    className: CELL,
    render: (value) => <Badge variant="outline">{value}</Badge>,
  }
  const status: Column<PrescriptionRow> = {
    key: 'shownStatus',
    label: t('fields.status'),
    className: CELL,
    render: (_value, { shownStatus }) => <Badge variant={STATUS_BADGE[shownStatus]}>{t(`status.${shownStatus}`)}</Badge>,
  }
  const menu: Column<PrescriptionRow> = {
    key: 'actions',
    label: tCommon('actions'),
    sortable: false,
    sticky: 'right',
    className: CELL,
    render: (_value, row) => <RowMenu prescription={row} {...actions} />,
  }

  const isNarrowed = hasFilters(filters) || search !== ''

  // The shared table changes its page by itself, and leaves the person looking at the end of the next one
  const listTop = useRef<HTMLDivElement>(null)
  const showStartOfPage = ({ target }: MouseEvent) => {
    if ((target as Element).closest('[data-testid="data-table-pagination"] button')) {
      listTop.current?.scrollIntoView({ block: 'start' })
    }
  }

  return (
    <div className="space-y-4">
      <ListSearch search={search} onSearch={onSearch} placeholder={t('search_placeholder')} />
      <div ref={listTop} className="scroll-mt-20" onClick={showStartOfPage}>
        <DataTable
          columns={[number, date, patient, prescriber, medications, status, menu]}
          mobileColumns={[patient, number, date, medications, status, menu]}
          data={shownKey === listKey ? found : NONE}
          loading={loading}
          emptyState={{
            icon: FileText,
            title: t(isNarrowed ? 'no_matches.title' : 'empty.title'),
            description: t(isNarrowed ? 'no_matches.description' : 'empty.description'),
          }}
        />
      </div>
    </div>
  )
}

function RowMenu({ prescription, onView, onEdit, onCancel, onDownloadPDF, isDownloading }: PrescriptionActions & { prescription: Prescription }) {
  const t = useTranslations('prescriptions')
  const tCommon = useTranslations('common')

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('actions.menu', { number: prescription.prescription_number })}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className="min-h-[44px]" onSelect={() => onView(prescription)}>
          <Eye />
          {t('actions.view')}
        </DropdownMenuItem>
        {onEdit && canEditPrescription(prescription) && (
          <DropdownMenuItem className="min-h-[44px]" onSelect={() => onEdit(prescription)}>
            <Pencil />
            {tCommon('edit')}
          </DropdownMenuItem>
        )}
        {onDownloadPDF && (
          <DropdownMenuItem className="min-h-[44px]" disabled={isDownloading} onSelect={() => onDownloadPDF(prescription)}>
            <Download />
            {t('actions.download_pdf')}
          </DropdownMenuItem>
        )}
        {onCancel && prescription.status === 'active' && (
          <DropdownMenuItem className="min-h-[44px] text-destructive" onSelect={() => onCancel(prescription)}>
            <XCircle />
            {t('actions.cancel')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
