/** Reads one answer of the entry mode on the server: by itself when it is clear, with the model when it is not */
import type { ClinicDataLoader } from '../data-tools'
import { categoryPath } from '../actions/plan'
import { getEntityFields, type EntityType, type EntryField, type RecordSource } from '../contexts/EntityContextBuilder'
import { buildEntrySystemPrompt } from '../prompts/entry-prompt'
import type { Row } from '../snapshot/rows'
import { loadCategories } from '../snapshot/sources'
import type { Message } from '../types'
import { matchRecords, needsReading, readEntryValue, tidyText, type EntryProblem, type EntryRecord } from './values'

export interface EntryAnswer {
  value: string | number | null
  /** How the person reads it, when it is not the value itself */
  label?: string
  detail?: Record<string, unknown>
  problem?: EntryProblem | 'notFound' | 'ambiguous' | 'required' | 'help'
  /** Names to choose from */
  options?: string[]
  /** What the model explains when the person asks */
  message?: string
}

export interface EntryReader {
  loader: ClinicDataLoader
  today: string
  language: string
  /** Name of what is being created */
  record: string
  /** Name of a field, and of each of its options */
  label: (field: string, option?: string) => string
  /** What the app tells the person about a field */
  hint: (field: EntryField) => string
  ask: (messages: Message[]) => Promise<string>
}

const MAX_OPTIONS = 12
/** Names the model gets to choose from: "la luz" is "Servicios / Electricidad" */
const MAX_NAMES = 150

const CATEGORY_TYPES: Partial<Record<RecordSource, string>> = {
  platforms: 'marketing_platform',
  service_categories: 'service',
  supply_categories: 'supply',
  asset_categories: 'asset',
  fixed_cost_categories: 'fixed_cost',
  expense_categories: 'expense',
}

const nameOf = (row: Row) => String(row.display_name || row.name || '')

async function categoryRecords(from: RecordSource, clinicId: string): Promise<EntryRecord[]> {
  const rows = (await loadCategories(clinicId)).filter(
    (row) => row.entity_type === CATEGORY_TYPES[from] && row.is_active !== false
  )
  return rows.map((row) => {
    if (from === 'platforms') return { id: String(row.id), label: nameOf(row) }
    // The forms save the name of a category. Expenses also keep its parent apart
    const parent = row.parent_id ? rows.find((other) => other.id === row.parent_id) : undefined
    const category = nameOf(parent ?? row)
    return {
      id: category,
      label: categoryPath(row, rows),
      detail:
        from === 'expense_categories'
          ? { category_id: (parent ?? row).id, ...(parent && { subcategory: nameOf(row) }) }
          : undefined,
    }
  })
}

/** What a field can point to, limited to the clinic and to what the person may see */
async function recordsOf(from: RecordSource, loader: ClinicDataLoader): Promise<EntryRecord[]> {
  if (from === 'patients' || from === 'services') {
    if (!(await loader.canRead(from))) return []
    const { rows } = await loader.load(from)
    if (from === 'patients') return rows.map((row) => ({ id: String(row.id), label: String(row.full_name ?? '') }))
    return rows.map(({ id, name, est_minutes, price_cents, variable_cost_cents, total_cost_cents }) => ({
      id: String(id),
      label: String(name ?? ''),
      detail: { est_minutes, price_cents, variable_cost_cents, total_cost_cents },
    }))
  }
  return categoryRecords(from, loader.clinicId)
}

async function readWithModel(
  field: EntryField,
  said: string,
  options: string[],
  reader: EntryReader
): Promise<{ intent: string; value: unknown; message?: string }> {
  const { today, language, record, label, hint, ask } = reader
  const answer = await ask([
    { role: 'system', content: buildEntrySystemPrompt({ field, record, label: label(field.name), hint: hint(field), today, options, language }) },
    { role: 'user', content: said },
  ])
  try {
    const { intent, value, message } = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1))
    return { intent: String(intent ?? 'value'), value, message: message ? String(message) : undefined }
  } catch {
    console.warn('[Lara entry] The model did not answer with the expected format')
    return { intent: 'help', value: null }
  }
}

export async function readEntry(entity: EntityType, name: string, said: string, reader: EntryReader): Promise<EntryAnswer> {
  const field = getEntityFields(entity).find((item) => item.name === name)
  if (!field) throw new Error(`Unknown field ${entity}.${name}`)
  const { loader, today, label } = reader

  const labels = field.kind === 'choice' ? Object.fromEntries(field.options.map((key) => [key, label(name, key)])) : {}
  const records = field.kind === 'record' ? await recordsOf(field.from, loader) : []

  const read = (raw: unknown): EntryAnswer => {
    if (field.kind === 'record') {
      const matches = matchRecords(String(raw ?? ''), records)
      if (matches.length === 1) {
        const [{ id, label: title, detail }] = matches
        return { value: id, label: title, detail }
      }
      // The main categories fit on the screen. A list of patients does not
      const known = field.from === 'patients' || field.from === 'services' ? [] : records.filter((item) => !item.label.includes(' / '))
      return {
        value: null,
        problem: matches.length > 1 ? 'ambiguous' : 'notFound',
        options: (matches.length > 1 ? matches : known).slice(0, MAX_OPTIONS).map((record) => record.label),
      }
    }
    const { value, problem } = readEntryValue(field, raw, today, labels)
    if (problem) return { value: null, problem, options: field.kind === 'choice' ? Object.values(labels) : undefined }
    return { value, label: field.kind === 'choice' ? labels[value] : undefined }
  }

  const direct = field.kind === 'text' ? { value: tidyText(field, said) } : read(said)
  const clear = field.kind === 'text' ? !needsReading(field, said) : !('problem' in direct && direct.problem)
  if (clear) return direct

  // Patients stay in the app: the model only takes the name out of the sentence
  const names = field.kind === 'record' && field.from !== 'patients' ? records.slice(0, MAX_NAMES).map((item) => item.label) : []
  const { intent, value, message } = await readWithModel(field, said, [...Object.values(labels), ...names], reader)
  if (intent === 'skip') return field.required ? { value: null, problem: 'required' } : { value: null }
  if (intent === 'help' || value === null || value === undefined) {
    // "Ana" may be three patients: their names help more than any explanation
    return { ...('problem' in direct ? direct : {}), value: null, problem: ('problem' in direct && direct.problem) || 'help', message }
  }
  return read(value)
}
