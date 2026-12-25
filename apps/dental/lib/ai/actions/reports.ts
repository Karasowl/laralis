/** Text of the read-only analyses, as markdown. Each one gets the data from analysis.ts */
import type { comparePeriods, forecastIncome, lowMarkupServices, patientRetention, simulatePrices, suppliesToBuy } from './analysis'
import { formatDay, formatDifference, formatPercent, plain, type ActionText } from './text'

type Range = { from: string; to: string }

const days = ({ from, to }: Range, { locale }: ActionText) => ({ from: formatDay(from, locale), to: formatDay(to, locale) })
const share = (value: number | null, { locale }: ActionText) => formatPercent(value ?? 0, locale)

export function simulationReport(data: ReturnType<typeof simulatePrices>, text: ActionText): string {
  const { t, money, locale } = text
  return [
    `**${t('results.simulate.title')}**`,
    '',
    data.before.total_treatments > 0
      ? t('results.simulate.impact', {
          ...days(data, text),
          count: data.before.total_treatments,
          before: money(data.before.total_monthly_revenue_cents),
          after: money(data.after.total_monthly_revenue_cents),
          change: formatDifference(data.after.revenue_change_pct, text),
        })
      : t('results.simulate.noSales', days(data, text)),
    '',
    ...data.simulation_by_service.map((service) => {
      const prices = `- **${plain(service.service_name)}**: ${money(service.current_price_cents)} → ${money(service.new_price_cents)}`
      const { current_margin_pct: before, new_margin_pct: after } = service
      return before === null || after === null
        ? prices
        : `${prices}. ${t('results.simulate.markup', { before: formatPercent(before, locale), after: formatPercent(after, locale) })}`
    }),
  ].join('\n')
}

export function forecastReport(data: ReturnType<typeof forecastIncome>, text: ActionText): string {
  const { t, money } = text
  if (data.income_cents === 0) return t('results.forecast.empty', days(data, text))
  return [
    `**${t('results.forecast.title', { days: data.days, amount: money(data.projected_cents) })}**`,
    '',
    `- ${t('results.forecast.basis', { ...days(data, text), daily: money(data.daily_cents), count: data.treatments })}`,
    `- ${t('results.forecast.trend', {
      last: money(data.last_30_cents),
      previous: money(data.previous_30_cents),
      change: formatDifference(data.change_pct, text),
    })}`,
    `- ${t('results.forecast.note')}`,
  ].join('\n')
}

export function lowMarkupReport(data: ReturnType<typeof lowMarkupServices>, text: ActionText): string {
  const { t, money, locale } = text
  const min = formatPercent(data.min_pct, locale)
  return [
    `**${t('results.lowMarkup.title', { min })}**`,
    '',
    ...(data.low.length === 0
      ? [t('results.lowMarkup.none', { min })]
      : data.low.map(
          (service) =>
            `- **${plain(service.name)}**: ${t('results.lowMarkup.item', {
              markup: formatPercent(service.markup_pct, locale),
              price: money(service.price_cents),
              cost: money(service.cost_cents),
              suggested: money(service.suggested_price_cents),
              min,
            })}`
        )),
    ...(data.without_cost.length > 0
      ? ['', t('results.lowMarkup.withoutCost', { names: data.without_cost.map(plain).join(', ') })]
      : []),
  ].join('\n')
}

export function retentionReport(data: ReturnType<typeof patientRetention>, text: ActionText): string {
  const { t } = text
  const title = `**${t('results.retention.title', days(data, text))}**`
  if (data.attended === 0) return [title, '', t('results.retention.empty')].join('\n')
  return [
    title,
    '',
    `- ${t('results.retention.attended', { attended: data.attended, total: data.total, share: share(data.attended_pct, text) })}`,
    `- ${t('results.retention.returning', { returning: data.returning, share: share(data.returning_pct, text), first: data.new })}`,
    `- ${t('results.retention.visits', { one: data.one_visit, few: data.two_or_three, many: data.four_or_more })}`,
  ].join('\n')
}

export function suppliesReport(data: ReturnType<typeof suppliesToBuy>, text: ActionText): string {
  const { t } = text
  const title = `**${t('results.supplies.title', { days: data.days_ahead })}**`
  if (data.total === 0) return [title, '', t('results.supplies.empty')].join('\n')
  if (data.items.length === 0) return [title, '', t('results.supplies.none')].join('\n')
  return [
    title,
    '',
    ...data.items.map(
      (item) =>
        `- **${plain(item.name)}**: ${t(`results.supplies.${item.status}`, {
          stock: item.stock,
          days: item.days_left ?? 0,
          buy: item.to_buy,
        })}`
    ),
  ].join('\n')
}

export function comparisonReport(data: ReturnType<typeof comparePeriods>, text: ActionText): string {
  const { t, money, locale } = text
  const isMoney = (metric: string) => ['income', 'expenses', 'unrecorded_outside', 'profit'].includes(metric)
  const range = (period: Range) => t('results.compare.range', days(period, text))
  return [
    `**${t('results.compare.title', { first: range(data.first), second: range(data.second) })}**`,
    '',
    ...data.metrics.map(({ metric, before, after, change_pct }) => {
      const value = (amount: number) => (isMoney(metric) ? money(amount) : new Intl.NumberFormat(locale).format(amount))
      return `- ${t(`results.compare.${metric}`)}: ${value(before)} → ${value(after)} (${formatDifference(change_pct, text)})`
    }),
  ].join('\n')
}
