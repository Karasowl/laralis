export type RequirementId =
  | 'depreciation'
  | 'fixed_costs'
  | 'cost_per_min'
  | 'supplies'
  | 'service_recipe'

/** The order of the initial setup, which the help tells too */
export const STEP_IDS: RequirementId[] = [
  'depreciation',
  'fixed_costs',
  'cost_per_min',
  'supplies',
  'service_recipe'
]

export const STEP_ROUTES: Record<RequirementId, string> = {
  depreciation: '/assets',
  fixed_costs: '/fixed-costs',
  cost_per_min: '/time',
  supplies: '/supplies',
  service_recipe: '/services'
}

/** A service may use no material, so the guide suggests its supplies and does not wait for them */
export const SUGGESTED_STEP: RequirementId = 'supplies'
