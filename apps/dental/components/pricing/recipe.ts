/** What a service uses of one supply */
export type RecipeEntry = { supply_id: string; qty: number }

/** One line for each supply. The decimals beyond the fourth are noise from adding fractions. */
export function mergeRecipe(lines: RecipeEntry[]): RecipeEntry[] {
  const totals = new Map<string, number>()
  for (const { supply_id, qty } of lines) totals.set(supply_id, (totals.get(supply_id) ?? 0) + qty)
  return Array.from(totals, ([supply_id, qty]) => ({ supply_id, qty: Math.round(qty * 10_000) / 10_000 }))
}

/** How much of each supply a recipe uses */
export const recipeTotals = (lines: RecipeEntry[]) =>
  new Map(mergeRecipe(lines).map(({ supply_id, qty }) => [supply_id, qty]))

export interface RecipeChange {
  supply_id: string
  /** Null when the supply was not in the recipe */
  before: number | null
  /** Null when it was taken out */
  now: number | null
}

/** What is different between two recipes, whatever the order of their lines. */
export function recipeChanges(before: RecipeEntry[], now: RecipeEntry[]): RecipeChange[] {
  const old = recipeTotals(before)
  const current = recipeTotals(now)
  return Array.from(new Set([...before, ...now].map(({ supply_id }) => supply_id)))
    .map((supply_id) => ({ supply_id, before: old.get(supply_id) ?? null, now: current.get(supply_id) ?? null }))
    .filter((change) => change.before !== change.now)
}
