'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Cell, Pie, PieChart, ResponsiveContainer, Sector, Tooltip } from 'recharts'
import type { PieSectorDataItem } from 'recharts/types/polar/Pie'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ChartTooltip } from './ChartTooltip'
import { FitAmount } from './FitAmount'
import { buildServiceSlices, type ServiceAmount } from './service-slices'

interface ServicePieProps {
  data: ServiceAmount[]
  /** The amounts that give each service its color. */
  colorsOf: ServiceAmount[]
  /** Money or treatments, as text. */
  write: (value: number) => string
  valueLabel: string
  shareLabel: string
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

const RADIAN = Math.PI / 180

/** One slice for each service that brought something, with its names below and the detail of the chosen one. */
export function ServicePie({ data, colorsOf, write, valueLabel, shareLabel }: ServicePieProps) {
  const t = useTranslations('dashboardComponents.serviceBreakdown')
  const tCommon = useTranslations('common')
  const [chosen, setChosen] = useState<string | null>(null)

  const slices = useMemo(() => buildServiceSlices(data, colorsOf).map((slice) => ({
    ...slice,
    ...SLICE_COLORS[slice.color],
    name: slice.isOthers ? t('others', { count: slice.services }) : slice.name,
  })), [data, colorsOf, t])

  const activeIndex = slices.findIndex((slice) => slice.id === chosen)
  const active = slices[activeIndex]
  const toggle = (id: string) => setChosen((current) => (current === id ? null : id))

  return (
    <>
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie
            data={slices}
            dataKey="value"
            nameKey="name"
            // The names below do the same with the keyboard, and they say what they are
            rootTabIndex={-1}
            outerRadius="85%"
            // A single slice has no neighbour, and its line would look like a cut
            stroke={slices.length > 1 ? '#fff' : 'none'}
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
            activeIndex={active ? activeIndex : undefined}
            activeShape={({ outerRadius = 0, ...sector }: PieSectorDataItem) => (
              <Sector {...sector} outerRadius={outerRadius + 8} />
            )}
            onClick={(_, index) => toggle(slices[index].id)}
          >
            {slices.map((slice) => <Cell key={slice.id} fill={slice.fill} />)}
          </Pie>
          <Tooltip
            content={({ active: visible, payload }) => {
              const slice = visible ? payload?.[0]?.payload : null
              return slice ? (
                <ChartTooltip
                  // With a finger it stays open over the rest, and the detail below says the same
                  className="[@media(hover:none)]:hidden"
                  title={slice.name}
                  rows={[{ name: `${slice.share.toFixed(1)}%`, value: write(slice.value), color: slice.fill }]}
                />
              ) : null
            }}
          />
        </PieChart>
      </ResponsiveContainer>

      <ul className="mt-2 flex flex-wrap justify-center gap-1">
        {slices.map((slice) => (
          <li key={slice.id} className="max-w-full">
            <button
              type="button"
              aria-pressed={active === slice}
              onClick={() => toggle(slice.id)}
              className={cn(
                'flex min-h-11 max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs transition-colors hover:bg-muted [@media(pointer:fine)]:min-h-8',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active === slice && 'bg-muted ring-1 ring-primary'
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
              onClick={() => setChosen(null)}
              aria-label={tCommon('close')}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-4">
            <div className="min-w-0">
              <dt className="text-sm text-muted-foreground">{valueLabel}</dt>
              <dd className="break-words text-lg font-semibold tabular-nums"><FitAmount amount={write(active.value)} /></dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">{shareLabel}</dt>
              <dd className="text-lg font-semibold tabular-nums">{active.share.toFixed(1)}%</dd>
            </div>
          </dl>
        </div>
      )}
    </>
  )
}
