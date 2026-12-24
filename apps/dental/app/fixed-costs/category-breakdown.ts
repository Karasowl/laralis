import type { CategoryRow } from '@/hooks/use-categories'
import type { FixedCost } from '@/hooks/use-fixed-costs'

export interface CategoryTotal {
  category: string
  label: string
  totalCents: number
}

/**
 * The name that the person reads for a stored category. Old costs keep the code of a shared one and the
 * others its name, and both are the same category. That name is in Spanish, so the other languages
 * translate its code.
 */
export function categoryNamer(rows: CategoryRow[], locale: string, translate: (code: string) => string) {
  return (stored: string) => {
    const shared = rows.find((row) => !row.clinic_id && (row.name === stored || row.display_name === stored))
    const translated = translate(shared?.name ?? stored)
    if (!shared?.display_name || (locale !== 'es' && translated !== shared.name)) return translated
    return shared.display_name
  }
}

/**
 * Adds up the costs of each category, in alphabetical order. The same category can be stored as its
 * code or as its text, so the lines are joined by the name that the person reads.
 */
export function groupByCategory(
  costs: Pick<FixedCost, 'category' | 'amount_cents'>[],
  labelOf: (category: string) => string
): CategoryTotal[] {
  const groups = new Map<string, CategoryTotal>()
  for (const { category, amount_cents } of costs) {
    const label = labelOf(category)
    const key = label.trim().toLocaleLowerCase()
    const group = groups.get(key)
    if (group) group.totalCents += amount_cents
    else groups.set(key, { category, label, totalCents: amount_cents })
  }
  return Array.from(groups.values())
    .filter((group) => group.totalCents > 0)
    .sort((a, b) => a.label.localeCompare(b.label))
}
