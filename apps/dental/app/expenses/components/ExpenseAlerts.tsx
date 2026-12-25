'use client'

import Link from 'next/link'
import { TrendingUp, ShoppingCart, AlertTriangle } from 'lucide-react'
import { useSupplyCategories } from '@/app/supplies/components/use-supply-categories'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { formatCurrency } from '@/lib/money'

type BudgetAlertSeverity = 'high' | 'medium' | 'low'

interface BudgetAlert {
  message: string
  severity: BudgetAlertSeverity
  details: {
    planned: number
    actual: number
    variance: number
    percentage: number
  }
}

interface LowStockItem {
  id: string
  name: string
  stock_quantity: number
  min_stock_alert: number
  /** Nobody wrote another minimum for this supply */
  is_default_minimum?: boolean
  category?: string | null
}

interface PriceChangeItem {
  id: string
  name: string
  price_change_percentage: number
  registered_price_cents: number
  last_purchase_price_cents: number
}

interface AlertsData {
  budget_alerts: BudgetAlert[]
  low_stock: LowStockItem[]
  low_stock_count: number
  price_changes: PriceChangeItem[]
  price_changes_count: number
  summary: {
    total_alerts: number
    by_severity: {
      high: number
      medium: number
      low: number
    }
  }
}

interface ExpenseAlertsProps {
  alerts: AlertsData | null
  canSeeSupplies: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: (key: string, params?: any) => string
}

function severityBadgeClass(severity: BudgetAlertSeverity): string {
  if (severity === 'high') return 'border-red-300 text-red-700 bg-destructive/10 dark:border-red-800 dark:text-red-300'
  if (severity === 'medium') {
    return 'border-amber-300 text-amber-700 bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:bg-amber-950/30'
  }
  return 'border-green-300 text-green-700 bg-green-50 dark:border-green-800 dark:text-green-300 dark:bg-green-950/30'
}

export function ExpenseAlertsCard({ alerts, canSeeSupplies, t }: ExpenseAlertsProps) {
  const { nameOf } = useSupplyCategories()

  const moreInSupplies = (count: number) =>
    count > 0 && <p className="text-xs text-muted-foreground">{t('alerts.more', { count })}</p>

  const renderAlerts = () => {
    if (!alerts || alerts.summary.total_alerts === 0) {
      return <p className="text-sm text-muted-foreground">{t('alerts.empty')}</p>
    }

    return (
      <div className="space-y-4">
        {alerts.budget_alerts.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-amber-500" />
              {t('alerts.budgetTitle')}
            </h4>
            <div className="space-y-2">
              {alerts.budget_alerts.map((alert, index) => (
                <div key={index} className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-1 dark:border-amber-800 dark:bg-amber-950/20">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-amber-900 dark:text-amber-200">{alert.message}</p>
                    <Badge variant="outline" className={severityBadgeClass(alert.severity)}>
                      {t(`alerts.severity.${alert.severity}`)}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-amber-900/80 dark:text-amber-200/80">
                    <div>
                      {t('alerts.budgetPlanned')}: {formatCurrency(alert.details.planned)}
                    </div>
                    <div>
                      {t('alerts.budgetActual')}: {formatCurrency(alert.details.actual)}
                    </div>
                    <div>
                      {t('alerts.budgetVariance')}: {formatCurrency(alert.details.variance)} (
                      {alert.details.percentage}%)
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {alerts.low_stock.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-destructive" />
              {t('alerts.lowStockTitle')}
            </h4>
            <div className="space-y-2">
              {alerts.low_stock.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 break-words">
                    <p className="text-sm font-medium text-red-700 dark:text-red-300">{item.name}</p>
                    <p className="text-xs text-red-700 dark:text-red-300">
                      {t(item.is_default_minimum ? 'alerts.lowStockDefault' : 'alerts.lowStockIndicator', {
                        current: item.stock_quantity,
                        minimum: item.min_stock_alert,
                      })}
                    </p>
                  </div>
                  {item.category && (
                    // Half of the row at most, so the name of the supply always has the other half
                    <Badge variant="outline" className="max-w-[50%] rounded-xl border-red-300 text-red-700 dark:border-red-800 dark:text-red-300">
                      <span className="min-w-0 break-words">{nameOf(item.category)}</span>
                    </Badge>
                  )}
                </div>
              ))}
              {moreInSupplies(alerts.low_stock_count - alerts.low_stock.length)}
            </div>
          </div>
        )}

        {alerts.price_changes.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-primary" />
              {t('alerts.priceChangesTitle')}
            </h4>
            <div className="space-y-2">
              {alerts.price_changes.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-primary/30 bg-primary/10 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 break-words">
                    <p className="text-sm font-medium text-blue-700 dark:text-blue-300">{item.name}</p>
                    <p className="text-xs text-blue-700 dark:text-blue-300">
                      {item.price_change_percentage > 0
                        ? t('alerts.priceChangeUp', { value: item.price_change_percentage })
                        : t('alerts.priceChangeDown', { value: Math.abs(item.price_change_percentage) })}
                    </p>
                  </div>
                  <div className="max-w-[60%] shrink-0 text-right text-xs text-blue-700 dark:text-blue-300">
                    <div>
                      {formatCurrency(item.registered_price_cents)} →{' '}
                      {formatCurrency(item.last_purchase_price_cents)}
                    </div>
                  </div>
                </div>
              ))}
              {moreInSupplies(alerts.price_changes_count - alerts.price_changes.length)}
            </div>
          </div>
        )}

        {canSeeSupplies && (alerts.low_stock.length > 0 || alerts.price_changes.length > 0) && (
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/supplies">{t('alerts.seeSupplies')}</Link>
          </Button>
        )}
      </div>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <AlertTriangle className="h-5 w-5" />
          {t('alerts.title')}
        </CardTitle>
      </CardHeader>
      <CardContent>{renderAlerts()}</CardContent>
    </Card>
  )
}
