'use client'

import { useTranslations } from 'next-intl'
import { Filter, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { hasFilters, NO_FILTERS, PRESCRIPTION_STATUSES, type PrescriptionFilterValues } from '../prescription-list'
import { PatientPicker, type PatientList } from './PatientPicker'

interface PrescriptionFiltersProps {
  filters: PrescriptionFilterValues
  onFiltersChange: (filters: PrescriptionFilterValues) => void
  patients: PatientList
}

const ALL = 'all'

export function PrescriptionFilters({ filters, onFiltersChange, patients }: PrescriptionFiltersProps) {
  const t = useTranslations('prescriptions')
  const change = (changes: Partial<PrescriptionFilterValues>) => onFiltersChange({ ...filters, ...changes })
  const clear = () => {
    onFiltersChange(NO_FILTERS)
    // This button goes away with the filters, and the keyboard would start the page again
    document.getElementById('prescriptions-status')?.focus({ preventScroll: true })
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <Filter className="h-4 w-4" />
            {t('filters.title')}
          </span>
          {hasFilters(filters) && (
            <Button variant="ghost" onClick={clear} className="-my-2.5 px-2 text-muted-foreground">
              <X className="mr-1 h-4 w-4" />
              {t('filters.reset')}
            </Button>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="prescriptions-status">{t('filters.status')}</Label>
            <Select value={filters.status || ALL} onValueChange={(value) => change({ status: value === ALL ? '' : value })}>
              <SelectTrigger id="prescriptions-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {/* Each text in its own element, or on a page translated by the browser touching this takes the whole screen away */}
                <SelectItem value={ALL}><span>{t('filters.all')}</span></SelectItem>
                {PRESCRIPTION_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}><span>{t(`status.${status}`)}</span></SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <PatientPicker
            id="prescriptions-patient"
            label={t('filters.patient')}
            patients={patients}
            value={filters.patientId || ALL}
            onChange={(value) => change({ patientId: value === ALL ? '' : value })}
            firstOption={{ value: ALL, label: t('filters.all') }}
          />

          <div className="space-y-2">
            <Label htmlFor="prescriptions-from">{t('filters.dateFrom')}</Label>
            <Input
              id="prescriptions-from"
              type="date"
              value={filters.startDate}
              onChange={(event) => change({ startDate: event.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="prescriptions-to">{t('filters.dateTo')}</Label>
            <Input
              id="prescriptions-to"
              type="date"
              value={filters.endDate}
              onChange={(event) => change({ endDate: event.target.value })}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
