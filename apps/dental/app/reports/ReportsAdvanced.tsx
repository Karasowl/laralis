'use client'

import { useTranslations } from 'next-intl'
import { AlertTriangle, Brain, Calendar, Target, TrendingDown, Zap } from 'lucide-react'
import { CapacityUtilization } from '@/components/dashboard/advanced/CapacityUtilization'
import { PatientAnalysis } from '@/components/dashboard/advanced/PatientAnalysis'
import { FitAmount } from '@/components/dashboard/panel/FitAmount'
import { usePanelCurrency } from '@/components/dashboard/panel/PanelCurrency'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { BusinessInsights } from '@/lib/analytics'

interface ServiceInfo {
  id: string
  name: string
}

interface ReportsAdvancedProps {
  insights: BusinessInsights
  treatmentCount: number
  services: ServiceInfo[]
}

const FORECASTS = [
  { key: 'next_month', label: 'nextMonth', icon: Calendar },
  { key: 'next_quarter', label: 'nextQuarter', icon: Target },
  { key: 'year_end', label: 'yearEnd', icon: Zap },
] as const

/** How much the months of the clinic look like each other, which is all that the forecast knows. */
const monthsLikeness = (confidence: number) =>
  (confidence >= 0.8 ? 'alike' : confidence >= 0.6 ? 'someChange' : 'different')

/** What the clinic may collect, its patients, its free time and the services that are done less. */
export function ReportsAdvanced({ insights, treatmentCount, services }: ReportsAdvancedProps) {
  const t = useTranslations('reports.advanced')
  const { format } = usePanelCurrency()

  const getServiceName = (serviceId: string) => (
    services.find((service) => service.id === serviceId)?.name
      || t('services.serviceId', { id: serviceId.slice(0, 8) })
  )

  const { declining_services: decliningServices } = insights.service_analysis
  const forecast = insights.revenue_predictions
  const { available, monthsOfData, confidence } = forecast.next_month

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <CardTitle className="flex min-w-0 items-center gap-2 text-lg sm:text-2xl">
              <Brain className="h-5 w-5 shrink-0 text-purple-600 dark:text-purple-400" aria-hidden="true" />
              {t('revenuePredictions.title')}
            </CardTitle>
            {available && (
              <Badge variant="outline" className="whitespace-normal text-muted-foreground">
                {t(`revenuePredictions.${monthsLikeness(confidence)}`)}
              </Badge>
            )}
          </div>
          <CardDescription>{t('revenuePredictions.note')}</CardDescription>
        </CardHeader>
        <CardContent>
          {available ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {FORECASTS.map(({ key, label, icon: Icon }) => {
                const { predictedValue, confidence_interval: [min, max] } = forecast[key]
                return (
                  <div key={key} className="min-w-0 space-y-2 rounded-lg border p-4">
                    <h3 className="flex items-center gap-2 text-sm font-medium">
                      <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      {t(`revenuePredictions.${label}`)}
                    </h3>
                    <p className="text-xl font-bold tabular-nums sm:text-2xl md:text-xl lg:text-2xl">
                      <FitAmount amount={format(predictedValue)} />
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t('revenuePredictions.range', { min: format(min), max: format(max) })}
                    </p>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="rounded-md bg-muted/50 p-3 text-sm text-muted-foreground">
              {t('revenuePredictions.insufficientData', { months: monthsOfData })}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <PatientAnalysis insights={insights.patient_insights} hasTreatments={treatmentCount > 0} />
        <CapacityUtilization metrics={insights.operational_metrics} />
      </div>

      {decliningServices.length > 0 && (
        <Card className="border-orange-200 dark:border-orange-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-orange-700 dark:text-orange-400 sm:text-2xl">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t('alerts.decliningServices')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {decliningServices.map((service) => (
                <li key={service.service_id} className="flex items-start gap-3 rounded-lg bg-orange-50 p-3 dark:bg-orange-950/30">
                  <TrendingDown className="mt-0.5 h-5 w-5 shrink-0 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="break-words font-medium">{getServiceName(service.service_id)}</p>
                    <p className="text-sm">{t('alerts.periodDecline', { rate: Math.round(-service.decline_rate * 100) })}</p>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
