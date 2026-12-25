import { z } from 'zod'
import { idFrom } from '@/app/api/assets/sent-id'
import { listCategories, shownName } from '@/app/api/categories/category-store'
import { outsideLines, type OutsideLine } from '@/lib/calc/outside-lines'
import { isOutsidePayment } from '@/lib/calc/outside-work'
import { listConvexDocumentsByClinic, listConvexTable, upsertConvexDocumentByLegacyId } from '@/lib/convex/server'
import { resolveCategory } from '../expense-links'

type ImportedRecord = Record<string, any>

/** Work of a treatment that somebody outside did, and that has no payment in the expenses. */
export interface PendingOutsideWork extends OutsideLine {
  service_name: string
  /** Null for who may not see the patients. */
  patient_name: string | null
}

const MAX_AT_ONCE = 500
const WRITES_TOGETHER = 10

export const outsidePaymentsSchema = z.object({
  items: z.array(z.object({
    treatment_id: z.string().min(1),
    supply_id: z.string().min(1),
    // Zero is an answer too: that time nobody had to be paid
    amount_cents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  })).min(1).max(MAX_AT_ONCE),
})

const readAll = (table: string, clinicId: string) =>
  listConvexDocumentsByClinic(table, clinicId, 10000) as Promise<ImportedRecord[]>

/** Every line of the clinic, and the expenses that it was compared with. */
async function readLines(clinicId: string) {
  const [treatments, expenses, supplies, recipes] = await Promise.all([
    readAll('treatments', clinicId),
    readAll('expenses', clinicId),
    readAll('supplies', clinicId),
    // The recipes have no clinic. Only the lines with a supply of this one are read
    listConvexTable('service_supplies') as Promise<ImportedRecord[]>,
  ])
  return { expenses, lines: outsideLines({ treatments, expenses, supplies, recipes }) }
}

interface PendingQuery {
  /** The ones of these treatments, charged or not. Without them, every charged one of the dates. */
  treatmentIds: string[]
  from: string | null
  to: string | null
  seesPatients: boolean
}

export async function listPendingOutsideWork(
  clinicId: string,
  { treatmentIds, from, to, seesPatients }: PendingQuery
): Promise<PendingOutsideWork[]> {
  const { lines } = await readLines(clinicId)
  const chosen = lines.filter(({ treatment_id, is_charged, date, missing_cents }) => missing_cents > 0 && (treatmentIds.length > 0
    ? treatmentIds.includes(treatment_id)
    : is_charged && (!from || date >= from) && (!to || date <= to)))
  if (chosen.length === 0) return []

  const [services, patients] = await Promise.all([
    readAll('services', clinicId),
    seesPatients ? readAll('patients', clinicId) : [],
  ])
  const serviceNames = new Map(services.map((row) => [String(row.id), String(row.name ?? '')]))
  const patientNames = new Map(patients.map((row) =>
    [String(row.id), [row.first_name, row.last_name].filter(Boolean).join(' ')]))

  return chosen
    .map((line) => ({
      ...line,
      patient_id: seesPatients ? line.patient_id : '',
      service_name: serviceNames.get(line.service_id) ?? '',
      patient_name: patientNames.get(line.patient_id) || null,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name))
}

/** The one that the clinic used the last time, so all of these payments stay together. */
async function chooseCategory(clinicId: string, expenses: ImportedRecord[]) {
  const [last] = expenses
    .filter((expense) => expense.category && isOutsidePayment(expense))
    .sort((a, b) => String(b.expense_date).localeCompare(String(a.expense_date)))
  if (last) return { category: last.category, category_id: last.category_id ?? null, subcategory: last.subcategory ?? null }

  const lists = await Promise.all(['expenses', 'expense'].map((type) => listCategories(clinicId, type)))
  const own = lists.flat().find((row) => !row.parent_id && /laborator|especialist/i.test(String(row.display_name || row.name || '')))
  const found = own
    ? { category: shownName(own), category_id: String(own.id || own.legacyId) }
    : await resolveCategory(clinicId, { category: 'Otros' })
  return { category: 'Otros', category_id: null, ...found, subcategory: null }
}

/**
 * Writes down what was paid, each one with the date of its treatment, so its month stays right.
 * What somebody already wrote down is left as it is.
 */
export async function saveOutsidePayments(clinicId: string, items: z.infer<typeof outsidePaymentsSchema>['items']) {
  const { expenses, lines } = await readLines(clinicId)
  const amounts = new Map(items.map((item) => [`${item.treatment_id}:${item.supply_id}`, item.amount_cents]))
  const known = lines.filter((line) => amounts.has(`${line.treatment_id}:${line.supply_id}`))
  const wanted = known.filter(({ missing_cents }) => missing_cents > 0)
  const already = known.length - wanted.length
  // Somebody deleted the treatment, or opened it again, while the list was on screen
  const gone = amounts.size - known.length
  if (wanted.length === 0) return { created: 0, already, gone, total_cents: 0 }

  const category = await chooseCategory(clinicId, expenses)
  const now = new Date().toISOString()
  const rows = wanted.map((line) => {
    const key = `${line.treatment_id}:${line.supply_id}`
    const before = line.expected_cents - line.missing_cents
    return {
      // The same every time, so two people who answer at once write one expense
      id: idFrom(`outside:${clinicId}:${key}`),
      clinic_id: clinicId,
      expense_date: line.date,
      ...category,
      description: line.name,
      amount_cents: amounts.get(key)!,
      is_recurring: false,
      is_variable: true,
      expense_category: 'lab_fees',
      related_treatment_id: line.treatment_id,
      outside_supply_id: line.supply_id,
      ...(before > 0 && { outside_before_cents: before }),
      auto_processed: false,
      next_recurrence_date: null,
      created_at: now,
      updated_at: now,
    }
  })
  for (let start = 0; start < rows.length; start += WRITES_TOGETHER) {
    await Promise.all(rows.slice(start, start + WRITES_TOGETHER)
      .map((row) => upsertConvexDocumentByLegacyId('expenses', row.id, row)))
  }
  return {
    created: rows.length,
    already,
    gone,
    total_cents: rows.reduce((sum, row) => sum + row.amount_cents, 0),
  }
}
