import { useTranslations } from 'next-intl'
import { Card } from '@/components/ui/card'
import type { FixedCost } from '@/hooks/use-fixed-costs'
import { formatCurrency } from '@/lib/money'
import { groupByCategory } from '../category-breakdown'

const CATEGORY_COLORS: Record<string, string> = {
  rent: 'bg-green-500',
  salaries: 'bg-purple-500',
  utilities: 'bg-yellow-500',
  insurance: 'bg-destructive/100',
  maintenance: 'bg-orange-500',
  education: 'bg-indigo-500',
  advertising: 'bg-pink-500',
  depreciation: 'bg-primary/100',
}
const OTHER_COLOR = 'bg-gray-500'
const UNKNOWN = '-'

interface CategoryBreakdownCardProps {
  costs: FixedCost[]
  /** Null until it is known. Without it every percentage would be wrong, so none is shown. */
  depreciationCents: number | null
  /** The name of a stored category */
  nameOf: (category: string) => string
}

export function CategoryBreakdownCard({ costs, depreciationCents, nameOf }: CategoryBreakdownCardProps) {
  const t = useTranslations()
  const manual = groupByCategory(costs, nameOf)
  if (manual.length === 0 && !depreciationCents) return null

  // Its line waits in its place, so on a phone the list below does not move when the amount arrives
  const automatic: BreakdownLine[] = depreciationCents === 0
    ? []
    : [{ category: 'depreciation', label: t('fixedCosts.categories.depreciation'), totalCents: depreciationCents }]
  const totalCents = depreciationCents === null
    ? null
    : manual.reduce((sum, line) => sum + line.totalCents, depreciationCents)

  return (
    <Card>
      <div className="p-4 sm:p-6">
        <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">{t('fixedCosts.categoryBreakdown')}</h3>
        <BreakdownSection title={t('fixedCosts.breakdownSections.manual')} lines={manual} totalCents={totalCents} />
        {manual.length > 0 && automatic.length > 0 && <div className="my-4 sm:my-6 border-t border-border" />}
        <BreakdownSection title={t('fixedCosts.breakdownSections.automatic')} lines={automatic} totalCents={totalCents} />
      </div>
    </Card>
  )
}

interface BreakdownLine {
  category: string
  label: string
  totalCents: number | null
}

interface BreakdownSectionProps {
  title: string
  lines: BreakdownLine[]
  totalCents: number | null
}

function BreakdownSection({ title, lines, totalCents }: BreakdownSectionProps) {
  if (lines.length === 0) return null

  return (
    <>
      <h4 className="text-xs sm:text-sm font-medium text-muted-foreground mb-2 sm:mb-3">{title}</h4>
      <div className="space-y-3 sm:space-y-4">
        {lines.map((line) => {
          const percentage = totalCents === null || line.totalCents === null ? null : (line.totalCents / totalCents) * 100
          const color = CATEGORY_COLORS[line.category] || OTHER_COLOR
          return (
            <div key={line.label} className="space-y-1.5 sm:space-y-2">
              {/* The amount goes below when the card is so narrow that it would cut the words of the name */}
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <div className={`w-3 h-3 sm:w-4 sm:h-4 rounded-full shrink-0 ${color}`} />
                  <span className="text-xs sm:text-sm font-medium min-w-0 break-words">{line.label}</span>
                </div>
                <span className="ml-auto text-xs sm:text-sm font-semibold tabular-nums shrink-0">
                  {line.totalCents === null ? UNKNOWN : formatCurrency(line.totalCents)}
                </span>
              </div>
              <div className="w-full bg-muted rounded-full h-1.5 sm:h-2">
                <div className={`h-1.5 sm:h-2 rounded-full ${color}`} style={{ width: `${percentage ?? 0}%` }} />
              </div>
              <div className="text-[10px] sm:text-xs text-muted-foreground text-right">
                {percentage === null ? UNKNOWN : `${percentage.toFixed(1)}%`}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}
