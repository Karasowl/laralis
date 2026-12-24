'use client'

import type { LucideIcon } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { FitAmount } from './panel/FitAmount'

export interface MetricCardProps {
  title: string
  /** Null while it loads, so the card keeps its place and never shows a false zero. */
  value: string | number | null
  icon: LucideIcon
  color?: string
  /** Null while it loads. */
  subtitle?: string | null
  className?: string
}

export function MetricCard({
  title,
  value,
  icon: Icon,
  color = 'text-primary',
  subtitle,
  className,
}: MetricCardProps) {
  return (
    <Card className={cn('transition-all duration-200 hover:shadow-lg hover:scale-[1.01]', className)}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <div className="shrink-0 rounded-lg bg-primary/10 p-2 backdrop-blur-sm dark:bg-primary/20">
          <Icon className={cn('h-4 w-4', color)} aria-hidden="true" />
        </div>
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
        {value === null
          ? <Skeleton className="h-7 w-32 sm:h-8" />
          : (
            <p className="break-words text-xl font-bold tabular-nums sm:text-2xl">
              <FitAmount amount={String(value)} />
            </p>
          )}
        {subtitle === null && <Skeleton className="mt-1 h-4 w-24" />}
        {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
      </CardContent>
    </Card>
  )
}
