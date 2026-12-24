import type { BookingConfig, TimeRange } from '@/app/api/settings/booking/booking-settings'

export type { TimeRange }

/** The numbers of the rules with their limits, the same ones that the server checks. */
export const RULES = {
  min_advance_hours: { min: 0, max: 168 },
  max_advance_days: { min: 1, max: 365 },
  slot_duration_minutes: { min: 5, max: 240 },
  buffer_minutes: { min: 0, max: 120 },
} as const
export type Rule = keyof typeof RULES
export const RULE_NAMES = Object.keys(RULES) as Rule[]

export const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const

export interface BookingForm {
  slug: string
  /** As they are being written: an empty field is not a zero. */
  rules: Record<Rule, string>
  config: BookingConfig
  serviceIds: string[]
}

export function toForm(data: {
  clinic: { slug: string | null }
  booking_config: BookingConfig
  selected_service_ids: string[]
}): BookingForm {
  const config = data.booking_config
  return {
    slug: data.clinic.slug ?? '',
    rules: Object.fromEntries(RULE_NAMES.map((rule) => [rule, String(config[rule])])) as BookingForm['rules'],
    config,
    serviceIds: data.selected_service_ids,
  }
}

export interface FormProblems {
  rules: Rule[]
  days: string[]
  services: boolean
}

export function findProblems({ rules, config, serviceIds }: BookingForm): FormProblems {
  const isValid = (rule: Rule) => {
    const value = Number(rules[rule])
    return rules[rule].trim() !== '' && Number.isInteger(value) && value >= RULES[rule].min && value <= RULES[rule].max
  }
  return {
    rules: RULE_NAMES.filter((rule) => !isValid(rule)),
    days: DAYS.filter((day) => {
      const range = config.working_hours[day]
      return range && !(range.start && range.end && range.start < range.end)
    }),
    services: config.enabled && serviceIds.length === 0,
  }
}

export const hasProblems = ({ rules, days, services }: FormProblems) => rules.length > 0 || days.length > 0 || services

export function toRequest({ slug, rules, config, serviceIds }: BookingForm) {
  const numbers = Object.fromEntries(RULE_NAMES.map((rule) => [rule, Number(rules[rule])]))
  return { slug: slug || null, service_ids: serviceIds, booking_config: { ...config, ...numbers } }
}
