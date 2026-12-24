import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface ChartTooltipRow {
  name: string
  value: string
  color?: string
}

interface ChartTooltipProps {
  title?: ReactNode
  rows: ChartTooltipRow[]
  testId?: string
  className?: string
}

/** Bubble shared by the charts of the panel. Color stays in the mark, not in the text. */
export function ChartTooltip({ title, rows, testId, className }: ChartTooltipProps) {
  return (
    <div
      data-testid={testId}
      className={cn(
        'max-w-[16rem] space-y-1 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-lg',
        className
      )}
    >
      {title && <p className="break-words font-medium">{title}</p>}
      {rows.map((row) => (
        <p key={row.name} className="flex flex-wrap items-center gap-x-2">
          <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
            {row.color && (
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: row.color }}
                aria-hidden="true"
              />
            )}
            {row.name}
          </span>
          <span className="ml-auto whitespace-nowrap font-medium tabular-nums">{row.value}</span>
        </p>
      ))}
    </div>
  )
}

export function ChartLegend({ items }: { items: { name: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.name} className="flex items-center gap-1.5">
          {item.dashed ? (
            <span
              className="h-0 w-5 shrink-0 border-t-2 border-dashed"
              style={{ borderColor: item.color }}
              aria-hidden="true"
            />
          ) : (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
          )}
          {item.name}
        </li>
      ))}
    </ul>
  )
}

/** Message over a chart that has nothing to draw. The axes stay, so nothing jumps. */
export function ChartEmptyNote({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
      <p className="max-w-xs rounded-lg border bg-card/95 p-3 text-center text-sm text-muted-foreground">{children}</p>
    </div>
  )
}

/** Cuts a long name of the axis, the full one stays in the bubble. */
export function shortLabel(value: string, max = 14): string {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value
}

/** Keeps "1 may" on one line, the chart breaks axis labels at normal spaces. */
export function unbrokenLabel(value: string | number): string {
  return String(value).replace(/ /g, '\u00a0')
}

export const AXIS_TICK = { fill: 'currentColor', fontSize: 12 }
