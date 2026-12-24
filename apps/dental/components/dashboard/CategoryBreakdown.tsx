'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Cell, Pie, PieChart, ResponsiveContainer, Sector, Tooltip } from 'recharts'
import type { PieSectorDataItem } from 'recharts/types/polar/Pie'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { ChartTooltip } from './panel/ChartTooltip'
import { usePanelCurrency } from './panel/PanelCurrency'
import { buildServiceSlices, type ServiceAmount } from './panel/service-slices'

interface CategoryBreakdownProps {
  /** Income collected per service, in cents. */
  data: ServiceAmount[]
}

// Neighbours stay apart for color blind readers. `ink` is the text that reads on each color.
const SLICE_COLORS = [
  { fill: '#2563eb', ink: '#ffffff' },
  { fill: '#10B981', ink: '#0f172a' },
  { fill: '#9333ea', ink: '#ffffff' },
  { fill: '#ef4444', ink: '#0f172a' },
  { fill: '#14B8A6', ink: '#0f172a' },
  { fill: '#F59E0B', ink: '#0f172a' },
  { fill: '#EC4899', ink: '#0f172a' },
  { fill: '#64748b', ink: '#ffffff' },
]
const OTHERS_COLOR = SLICE_COLORS[SLICE_COLORS.length - 1]

const RADIAN = Math.PI / 180

export function CategoryBreakdown({ data }: CategoryBreakdownProps) {
  const t = useTranslations('dashboardComponents.serviceBreakdown')
  const tCommon = useTranslations('common')
  const { format } = usePanelCurrency()
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const slices = useMemo(() => buildServiceSlices(data).map((slice, index) => ({
    ...slice,
    name: slice.isOthers ? t('others', { count: slice.services }) : slice.name,
    ...(slice.isOthers ? OTHERS_COLOR : SLICE_COLORS[index]),
  })), [data, t])

  const active = activeIndex === null ? undefined : slices[activeIndex]
  const toggle = (index: number) => setActiveIndex((current) => (current === index ? null : index))

  return (
    <Card className="flex flex-col transition-all duration-200 hover:shadow-lg">
      <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-4">
        <CardTitle className="text-base sm:text-lg">{t('title')}</CardTitle>
        <CardDescription className="text-xs sm:text-sm">{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col p-4 pt-0 sm:p-6 sm:pt-0">
        {slices.length === 0 ? (
          <p className="flex min-h-[200px] flex-1 items-center justify-center text-center text-sm text-muted-foreground">
            {t('empty')}
          </p>
        ) : (
          <>
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  outerRadius="85%"
                  labelLine={false}
                  label={({ cx, cy, midAngle, innerRadius, outerRadius, percent, index }) => {
                    if (percent < 0.08) return null
                    const radius = innerRadius + (outerRadius - innerRadius) * 0.6
                    return (
                      <text
                        x={cx + radius * Math.cos(-midAngle * RADIAN)}
                        y={cy + radius * Math.sin(-midAngle * RADIAN)}
                        fill={slices[index]?.ink}
                        textAnchor="middle"
                        dominantBaseline="central"
                        // It sits on top of the slice and would swallow the tap
                        pointerEvents="none"
                        className="text-xs font-medium"
                      >
                        {`${(percent * 100).toFixed(0)}%`}
                      </text>
                    )
                  }}
                  activeIndex={activeIndex ?? undefined}
                  activeShape={({ outerRadius = 0, ...sector }: PieSectorDataItem) => (
                    <Sector {...sector} outerRadius={outerRadius + 8} />
                  )}
                  onClick={(_, index) => toggle(index)}
                >
                  {slices.map((slice) => <Cell key={slice.name} fill={slice.fill} />)}
                </Pie>
                <Tooltip
                  content={({ active: visible, payload }) => {
                    const slice = visible ? payload?.[0]?.payload : null
                    return slice ? (
                      <ChartTooltip
                        title={slice.name}
                        rows={[{ name: `${slice.percent.toFixed(1)}%`, value: format(slice.value), color: slice.fill }]}
                      />
                    ) : null
                  }}
                />
              </PieChart>
            </ResponsiveContainer>

            <ul className="mt-2 flex flex-wrap justify-center gap-1">
              {slices.map((slice, index) => (
                <li key={slice.name} className="max-w-full">
                  <button
                    type="button"
                    aria-pressed={activeIndex === index}
                    onClick={() => toggle(index)}
                    className={cn(
                      'flex min-h-11 max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs transition-colors hover:bg-muted [@media(pointer:fine)]:min-h-8',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      activeIndex === index && 'bg-muted ring-1 ring-primary'
                    )}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: slice.fill }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">{slice.name}</span>
                  </button>
                </li>
              ))}
            </ul>

            {active && (
              <div className="mt-4 rounded-lg border bg-muted/50 p-3 animate-in fade-in-0 duration-200" role="status">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex min-w-0 items-center gap-2 font-medium">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: active.fill }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">{active.name}</span>
                  </p>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="-my-2.5 -mr-2.5 shrink-0"
                    onClick={() => setActiveIndex(null)}
                    aria-label={tCommon('close')}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-4">
                  <div>
                    <dt className="text-sm text-muted-foreground">{t('collected')}</dt>
                    <dd className="break-words text-lg font-semibold tabular-nums">{format(active.value)}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">{t('share')}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{active.percent.toFixed(1)}%</dd>
                  </div>
                </dl>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
