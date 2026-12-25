/**
 * In-memory query engine for Lara's read-only data tools. Pure: no I/O.
 */

import { z } from 'zod'
import type { DataRow } from './catalog'
import { DATA_TABLE_NAMES } from './catalog'
import { bucketDate, compareValues, isEmpty, normalizeText, toDay, toNumber, type DateBucket } from './values'

const MAX_ROWS = 200
const MAX_RESULT_CHARS = 40_000
export const EMPTY_GROUP_LABEL = '(sin dato)'

const scalar = z.union([z.string(), z.number(), z.boolean()])

export const querySchema = z
  .object({
    table: z.enum(DATA_TABLE_NAMES),
    filters: z
      .array(
        z
          .object({
            field: z.string().min(1),
            op: z.enum([
              'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'not_in', 'contains', 'is_null', 'not_null',
            ]),
            value: z.union([scalar, z.array(scalar)]).optional(),
          })
          .strict()
      )
      .max(20)
      .optional(),
    group_by: z.array(z.string().min(1)).max(3).optional(),
    metrics: z
      .array(
        z
          .object({
            op: z.enum(['count', 'count_distinct', 'sum', 'avg', 'min', 'max']),
            field: z.string().min(1).optional(),
          })
          .strict()
      )
      .max(8)
      .optional(),
    fields: z.array(z.string().min(1)).max(40).optional(),
    order_by: z
      .object({ field: z.string().min(1), direction: z.enum(['asc', 'desc']).optional() })
      .strict()
      .optional(),
    limit: z.number().int().min(1).max(MAX_ROWS).optional(),
    offset: z.number().int().min(0).optional(),
  })
  .strict()

export type DataQuery = z.infer<typeof querySchema>
type Filter = NonNullable<DataQuery['filters']>[number]
type Metric = NonNullable<DataQuery['metrics']>[number]

/** Error meant for the model, so it can correct its query */
export class DataQueryError extends Error {}

export interface DataQueryResult {
  total_matched: number
  total_results: number
  returned: number
  has_more: boolean
  results: DataRow[]
}

const BUCKETS = new Set(['day', 'week', 'month', 'year'])

function parseGroup(entry: string): { label: string; field: string; bucket?: DateBucket } {
  const [field, bucket] = entry.split(':')
  if (bucket !== undefined && !BUCKETS.has(bucket)) {
    throw new DataQueryError(`Unknown date bucket "${bucket}". Use day, week, month or year.`)
  }
  return { label: entry, field, bucket: bucket as DateBucket | undefined }
}

function metricName(metric: Metric): string {
  return metric.field ? `${metric.op}_${metric.field}` : metric.op
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b)
  return compareValues(a, b) === 0
}

function listOf(filter: Filter): Array<string | number | boolean> {
  if (!Array.isArray(filter.value)) throw new DataQueryError(`"${filter.op}" needs an array value.`)
  return filter.value
}

function matches(row: DataRow, filter: Filter): boolean {
  const value = row[filter.field]
  const empty = isEmpty(value)

  if (filter.op === 'is_null') return empty
  if (filter.op === 'not_null') return !empty
  if (filter.value === undefined) throw new DataQueryError(`"${filter.op}" needs a value.`)
  if (filter.op === 'in') return !empty && listOf(filter).some((item) => valuesEqual(value, item))
  if (filter.op === 'not_in') return empty || !listOf(filter).some((item) => valuesEqual(value, item))
  if (Array.isArray(filter.value)) throw new DataQueryError(`"${filter.op}" needs a single value.`)
  // Empty differs from any value, and is never equal, greater or smaller
  if (empty) return filter.op === 'neq'

  switch (filter.op) {
    case 'eq':
      return valuesEqual(value, filter.value)
    case 'neq':
      return !valuesEqual(value, filter.value)
    case 'contains':
      return normalizeText(value).includes(normalizeText(filter.value))
    case 'gt':
      return compareValues(value, filter.value) > 0
    case 'gte':
      return compareValues(value, filter.value) >= 0
    case 'lt':
      return compareValues(value, filter.value) < 0
    case 'lte':
      return compareValues(value, filter.value) <= 0
    default:
      return false
  }
}

function computeMetric(rows: DataRow[], metric: Metric): unknown {
  if (metric.op === 'count') {
    return metric.field ? rows.filter((row) => !isEmpty(row[metric.field!])).length : rows.length
  }
  if (!metric.field) throw new DataQueryError(`"${metric.op}" needs a field.`)
  const values = rows.map((row) => row[metric.field!]).filter((value) => !isEmpty(value))

  if (metric.op === 'count_distinct') return new Set(values.map(String)).size
  if (metric.op === 'min' || metric.op === 'max') {
    if (values.length === 0) return null
    const sign = metric.op === 'min' ? -1 : 1
    return values.reduce((best, value) => (compareValues(value, best) * sign > 0 ? value : best))
  }

  const numbers = values.map(toNumber).filter((value): value is number => value !== null)
  if (numbers.length === 0) return metric.op === 'sum' ? 0 : null
  const sum = numbers.reduce((total, value) => total + value, 0)
  return metric.op === 'sum' ? sum : Math.round((sum / numbers.length) * 100) / 100
}

function groupRows(rows: DataRow[], query: DataQuery): DataRow[] {
  const groups = (query.group_by ?? []).map(parseGroup)
  const metrics: Metric[] = query.metrics?.length ? query.metrics : [{ op: 'count' }]
  const byKey = new Map<string, { keys: unknown[]; rows: DataRow[] }>()

  for (const row of rows) {
    const keys = groups.map(({ field, bucket }) => {
      const value = bucket ? bucketDate(row[field], bucket) : row[field]
      return isEmpty(value) ? EMPTY_GROUP_LABEL : value
    })
    const id = JSON.stringify(keys.map(String))
    const entry = byKey.get(id)
    if (entry) entry.rows.push(row)
    else byKey.set(id, { keys, rows: [row] })
  }
  // A total over zero rows is still an answer
  if (groups.length === 0 && byKey.size === 0) byKey.set('[]', { keys: [], rows: [] })

  return Array.from(byKey.values()).map((entry) => {
    const result: DataRow = {}
    groups.forEach((group, index) => {
      result[group.label] = entry.keys[index]
    })
    metrics.forEach((metric) => {
      result[metricName(metric)] = computeMetric(entry.rows, metric)
    })
    return result
  })
}

function sortRows(rows: DataRow[], field: string, direction: 'asc' | 'desc'): DataRow[] {
  const sign = direction === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    if (isEmpty(a[field])) return isEmpty(b[field]) ? 0 : 1
    if (isEmpty(b[field])) return -1
    return compareValues(a[field], b[field]) * sign
  })
}

const usedFields = (query: DataQuery): string[] => [
  ...(query.filters ?? []).map((filter) => filter.field),
  ...(query.group_by ?? []).map((entry) => parseGroup(entry).field),
  ...(query.metrics ?? []).flatMap((metric) => (metric.field ? [metric.field] : [])),
  ...(query.fields ?? []),
]

export const usesField = (query: DataQuery, fields: string[]): boolean =>
  usedFields(query).some((field) => fields.includes(field))

function assertFields(query: DataQuery, available: Set<string>) {
  const unknown = usedFields(query).filter((field) => !available.has(field))
  if (unknown.length > 0) {
    throw new DataQueryError(
      `Unknown field(s): ${Array.from(new Set(unknown)).join(', ')}. Available: ${Array.from(available).sort().join(', ')}`
    )
  }
}

export function runDataQuery(rows: DataRow[], query: DataQuery, available: Set<string>): DataQueryResult {
  assertFields(query, available)

  const matched = rows.filter((row) => (query.filters ?? []).every((filter) => matches(row, filter)))
  const grouped = Boolean(query.group_by?.length || query.metrics?.length)

  let output = grouped ? groupRows(matched, query) : matched
  if (query.order_by) {
    const sortable = grouped ? new Set(Object.keys(output[0] ?? {})) : available
    if (output.length > 0 && !sortable.has(query.order_by.field)) {
      throw new DataQueryError(
        `Cannot order by "${query.order_by.field}". Use one of: ${Array.from(sortable).join(', ')}`
      )
    }
    output = sortRows(output, query.order_by.field, query.order_by.direction ?? 'asc')
  }

  const offset = query.offset ?? 0
  let page = output.slice(offset, offset + (query.limit ?? (grouped ? 100 : 50)))
  if (!grouped) {
    page = page.map((row) => {
      const fields = query.fields ?? Object.keys(row)
      return Object.fromEntries(fields.map((field) => [field, row[field] ?? null]))
    })
  }
  // Keep the answer within what the model can read; has_more tells it to page on
  while (page.length > 1 && JSON.stringify(page).length > MAX_RESULT_CHARS) {
    page = page.slice(0, Math.ceil(page.length / 2))
  }

  return {
    total_matched: matched.length,
    total_results: output.length,
    returned: page.length,
    has_more: offset + page.length < output.length,
    results: page,
  }
}

const MAX_SAMPLE_VALUES = 12

/** Columns with fill counts, date range, and the values of low-cardinality columns */
export function describeRows(rows: DataRow[], available: Set<string>) {
  return Array.from(available)
    .sort()
    .map((field) => {
      const values = rows.map((row) => row[field]).filter((value) => !isEmpty(value))
      const info: Record<string, unknown> = { field, filled: values.length }
      const days = values.map(toDay).filter((day): day is string => day !== null).sort()
      if (days.length > 0 && days.length === values.length) {
        info.from = days[0]
        info.to = days[days.length - 1]
        return info
      }
      const distinct = new Set(values.map(String))
      const categorical = /name$|^status$|^category$|^subcategory$|^channel$|^gender$|^is_|_type$|^payment_method$/.test(field)
      if (categorical && distinct.size > 0 && distinct.size <= MAX_SAMPLE_VALUES) {
        info.values = Array.from(distinct)
      }
      return info
    })
}
