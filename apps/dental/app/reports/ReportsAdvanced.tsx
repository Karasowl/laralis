'use client'

import { useTranslations } from 'next-intl'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Target,
  Zap,
  Brain,
  Calendar,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Star,
  Lightbulb
} from 'lucide-react'
import type { BusinessInsights } from '@/lib/analytics'
import { PatientAnalysis } from '@/components/dashboard/advanced/PatientAnalysis'
import { CapacityUtilization } from '@/components/dashboard/advanced/CapacityUtilization'
import { FormulaHelp, HelpTip } from '@/components/dashboard/panel/HelpTip'
import { usePanelCurrency } from '@/components/dashboard/panel/PanelCurrency'
import { BADGE_TONES, TEXT_TONES, type Tone } from '@/components/dashboard/panel/tones'

interface ServiceInfo {
  id: string
  name: string
}

interface ReportsAdvancedProps {
  insights: BusinessInsights
  treatmentCount: number
  services: ServiceInfo[]
}

/** The name keeps close to half of the row. When the amount does not fit next to it, it goes below. */
const ROW_NAME = 'flex min-w-0 grow basis-[45%] items-center gap-3'

export function ReportsAdvanced({ insights, treatmentCount, services }: ReportsAdvancedProps) {
  const t = useTranslations('reports')
  const tRoi = useTranslations('dashboardComponents.serviceROI.summary.tooltips.avgROI')
  const { format, formatPercent } = usePanelCurrency()

  // Helper to get service name from ID
  const getServiceName = (serviceId?: string): string => {
    const service = services.find(s => s.id === serviceId)
    return service?.name || t('advanced.services.serviceId', { id: (serviceId || '').slice(0, 8) })
  }

  const getTrendIcon = (trend: string) => {
    switch (trend) {
      case 'increasing': return <ArrowUpRight className={`h-4 w-4 shrink-0 ${TEXT_TONES.good}`} aria-hidden="true" />
      case 'decreasing': return <ArrowDownRight className={`h-4 w-4 shrink-0 ${TEXT_TONES.bad}`} aria-hidden="true" />
      default: return <Minus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    }
  }

  const getConfidenceLevel = (confidence: number): { label: string; tone: Tone } => {
    if (confidence >= 0.8) return { label: t('advanced.confidence.high'), tone: 'good' }
    if (confidence >= 0.6) return { label: t('advanced.confidence.medium'), tone: 'warning' }
    return { label: t('advanced.confidence.low'), tone: 'bad' }
  }

  const { most_profitable, growth_opportunities, declining_services } = insights.service_analysis
  // The route ranks every service, also the ones that lose money
  const profitable = most_profitable.filter((service) => service.roi === null || service.roi > 0).slice(0, 5)
  const opportunities = growth_opportunities.slice(0, 5)
  const bestRoi = Math.max(0, ...profitable.map((service) => service.roi ?? 0))

  return (
    <div className="space-y-6">
      {/* Revenue Predictions */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg sm:text-2xl">
            <Brain className="h-5 w-5 shrink-0 text-purple-600 dark:text-purple-400" aria-hidden="true" />
            {t('advanced.revenuePredictions.title')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { key: 'next_month', label: t('advanced.revenuePredictions.nextMonth'), icon: Calendar },
              { key: 'next_quarter', label: t('advanced.revenuePredictions.nextQuarter'), icon: Target },
              { key: 'year_end', label: t('advanced.revenuePredictions.yearEnd'), icon: Zap }
            ].map(period => {
              const prediction = insights.revenue_predictions[period.key as keyof typeof insights.revenue_predictions]
              const Icon = period.icon
              const confidence = getConfidenceLevel(prediction.confidence)

              return (
                <div key={period.key} className="p-4 border rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-primary" />
                      <span className="text-sm font-medium">{period.label}</span>
                    </div>
                    {prediction.available && getTrendIcon(prediction.trend)}
                  </div>

                  {prediction.available ? (
                  <div className="space-y-2">
                    <p className="text-xl font-bold tabular-nums sm:text-2xl md:text-xl lg:text-2xl">
                      {format(prediction.predictedValue)}
                    </p>

                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={BADGE_TONES[confidence.tone]}>
                        {confidence.label}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {Math.round(prediction.confidence * 100)}%
                      </span>
                    </div>
                    
                    <div className="text-xs text-muted-foreground">
                      {t('advanced.revenuePredictions.range')}: {format(prediction.confidence_interval[0])} - {format(prediction.confidence_interval[1])}
                    </div>
                  </div>
                  ) : (
                    <div className="rounded-md bg-muted/50 p-3 text-sm text-muted-foreground">
                      {t('advanced.revenuePredictions.insufficientData', { months: prediction.monthsOfData })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* Service Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg sm:text-2xl">
              <Star className="h-5 w-5 shrink-0 text-yellow-600 dark:text-yellow-400" aria-hidden="true" />
              {t('advanced.services.mostProfitable')}
              <HelpTip label={t('advanced.services.mostProfitable')}>
                <FormulaHelp formula={tRoi('formula')} explanation={tRoi('explanation')} />
              </HelpTip>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {profitable.length === 0 && (
              <p className="py-4 text-center text-sm text-muted-foreground">{t('advanced.services.empty')}</p>
            )}
            <div className="space-y-3">
              {profitable.map((service, index) => (
                <div key={service.service_id || index} className="flex items-center justify-between gap-3 p-3 bg-muted/50 rounded-lg">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="h-8 w-8 shrink-0 rounded-full bg-yellow-100 dark:bg-yellow-950 flex items-center justify-center">
                      <span className="text-xs font-bold text-yellow-800 dark:text-yellow-300">#{index + 1}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="break-words font-medium">{getServiceName(service.service_id)}</p>
                      <p className="text-xs text-muted-foreground">{t('advanced.services.treatmentCount', { count: service.frequency })}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end text-right">
                    <p className={`font-bold tabular-nums ${TEXT_TONES.good}`}>
                      {service.roi === null ? t('advanced.services.noCostBasis') : `${formatPercent(service.roi, 1)} ROI`}
                    </p>
                    {/* Against the best one of the list: a full bar for every service says nothing */}
                    {service.roi !== null && bestRoi > 0 && (
                      <Progress value={(service.roi / bestRoi) * 100} className="w-16 h-2" aria-hidden="true" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg sm:text-2xl">
              <Lightbulb className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              {t('advanced.services.growthOpportunities')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {opportunities.length === 0 && (
              <p className="py-4 text-center text-sm text-muted-foreground">{t('advanced.services.empty')}</p>
            )}
            <div className="space-y-3">
              {opportunities.map((opportunity, index) => (
                <div key={opportunity.service_id || index} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 bg-primary/10 rounded-lg">
                  <div className={ROW_NAME}>
                    <div className="h-8 w-8 shrink-0 rounded-full bg-primary/15 flex items-center justify-center">
                      <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="break-words font-medium">{getServiceName(opportunity.service_id)}</p>
                      <p className="text-xs text-muted-foreground">{t('advanced.services.treatmentCount', { count: opportunity.frequency })}</p>
                    </div>
                  </div>
                  <div className="ml-auto text-right">
                    <p className={`font-bold tabular-nums ${TEXT_TONES.info}`}>
                      {format(opportunity.potential_revenue)}
                    </p>
                    <p className="text-xs text-muted-foreground">{t('advanced.services.potential')}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Patient Analysis - New Component */}
      <div className="grid gap-4 md:grid-cols-2">
        <PatientAnalysis insights={insights.patient_insights} hasTreatments={treatmentCount > 0} />
        <CapacityUtilization metrics={insights.operational_metrics} />
      </div>

      {/* Declining Services Alert */}
      {declining_services.length > 0 && (
        <Card className="border-orange-200 dark:border-orange-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-orange-700 dark:text-orange-400 sm:text-2xl">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t('advanced.alerts.decliningServices')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {declining_services.map((service, index) => (
                <div key={service.service_id || index} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 bg-orange-50 dark:bg-orange-950/30 rounded-lg">
                  <div className={ROW_NAME}>
                    <TrendingDown className="h-5 w-5 shrink-0 text-orange-700 dark:text-orange-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="break-words font-medium">{getServiceName(service.service_id)}</p>
                      <p className="text-xs text-muted-foreground">{t('advanced.alerts.requiresAttention')}</p>
                    </div>
                  </div>
                  <div className="ml-auto text-right">
                    <p className="font-bold tabular-nums text-orange-700 dark:text-orange-400">
                      {(service.decline_rate * 100).toFixed(1)}%
                    </p>
                    <p className="text-xs text-muted-foreground">{t('advanced.alerts.periodDecline')}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Bug #25-27 fix: KPIs section removed - metrics already shown in Overview tab (BusinessMetricsGrid) */}
    </div>
  )
}
