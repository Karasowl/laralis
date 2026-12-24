import { Card, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

export const PROFIT_GRID = 'grid gap-4 md:gap-6 grid-cols-1 sm:grid-cols-2'
export const TWO_COLUMNS = 'grid gap-4 md:gap-6 grid-cols-1 md:grid-cols-2'
export const CHART_HEIGHT = 'h-[380px] sm:h-[440px]'
/** Closed goal card. Under 375 its title can take two lines, and it keeps that room when it takes one. */
export const GOAL_HEIGHT = 'h-[148px] min-[340px]:h-[132px] min-[375px]:h-[116px] sm:h-24'

export function ChartsSkeleton() {
  return (
    <div className={TWO_COLUMNS}>
      <Skeleton className={CHART_HEIGHT} />
      <Skeleton className={CHART_HEIGHT} />
    </div>
  )
}

export function BusinessMetricsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:gap-6 xl:grid-cols-4">
      {[1, 2, 3, 4].map((item) => <Skeleton key={item} className="h-44 sm:h-48" />)}
    </div>
  )
}

/** Cards of a tab that is opening for the first time. */
export function TabSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-6 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <Card key={item}>
            <CardHeader className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-6 w-32" />
            </CardHeader>
          </Card>
        ))}
      </div>
      <ChartsSkeleton />
    </div>
  )
}
