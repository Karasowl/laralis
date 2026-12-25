/**
 * What the clinic owes a lab or a specialist for each treatment, next to what its expenses say.
 *
 * A treatment that was charged always paid for that work, so its cost leaves the profit also when
 * nobody wrote the payment down. Each payment is matched with one treatment, or it would count twice.
 */
import { collectedRevenueCents } from './metrics'
import { costOf, isNamedIn, isOutsideWork, readPayment, readWork, type OutsideWork, type OutsideWorkSummary } from './outside-work'

type Row = Record<string, unknown>

export interface OutsideLine {
  treatment_id: string
  /** Line of the recipe that somebody else does. */
  supply_id: string
  service_id: string
  patient_id: string
  name: string
  /** Day of the treatment. */
  date: string
  expected_cents: number
  /** What is not in the expenses yet. */
  missing_cents: number
  /** The patient paid something for it, or paid and got the money back. */
  is_charged: boolean
}

export interface OutsideRows {
  /** Treatments of the clinic, of every date and state: a payment can belong to another month. */
  treatments: Row[]
  /** Expenses of the clinic, of every date. */
  expenses: Row[]
  recipes: Row[]
  supplies: Row[]
}

interface Open {
  line: OutsideLine
  left: number
  day: number
  people: Set<string>
  kinds: Set<string>
}

interface Payment {
  left: number
  day: number
  kinds: Set<string>
}

const amountOf = (row: Row) => Math.max(0, Number(row.amount_cents) || 0)
const dayOf = (date: unknown) => String(date || '').slice(0, 10)
const dayNumber = (date: unknown) => Date.parse(`${dayOf(date)}T00:00:00Z`) / 86_400_000 || 0
const keyOf = (treatmentId: unknown, supplyId: unknown) => `${treatmentId}:${supplyId}`
const alikeness = (some: Set<string>, others: Set<string>) => Array.from(some).filter(word => others.has(word)).length
/** Prices change a bit without anybody correcting the recipe, so this part of the cost is not a debt. */
const CLOSE_ENOUGH = 0.1

/** Each work of each treatment, with the cost that the treatment saved that day. */
function expectedLines({ treatments, recipes, supplies }: OutsideRows): OutsideLine[] {
  const outside = new Map(supplies.filter(isOutsideWork).map(supply => [String(supply.id), supply]))
  const recipeOf = new Map<string, Row[]>()
  for (const line of recipes) {
    if (!outside.has(String(line.supply_id))) continue
    const service = String(line.service_id)
    const known = recipeOf.get(service) ?? []
    // The same work twice in a recipe is one line with both, because one expense pays it
    const twin = known.find(other => String(other.supply_id) === String(line.supply_id))
    recipeOf.set(service, twin
      ? known.map(other => other === twin ? { ...twin, qty: (Number(twin.qty) || 0) + (Number(line.qty) || 0) } : other)
      : [...known, line])
  }

  return treatments.filter(({ status }) => status === 'completed').flatMap(treatment => {
    // The recipe is the one of today, so it can not weigh more than what was saved
    let left = Number(treatment.variable_cost_cents) || 0
    return (recipeOf.get(String(treatment.service_id)) ?? []).flatMap(line => {
      const supply = outside.get(String(line.supply_id))!
      const cents = Math.min(left, costOf(line, supply))
      if (cents <= 0) return []
      left -= cents
      return [{
        treatment_id: String(treatment.id ?? treatment.legacyId),
        supply_id: String(supply.id),
        service_id: String(treatment.service_id),
        patient_id: String(treatment.patient_id ?? ''),
        name: String(supply.name ?? '').trim(),
        date: dayOf(treatment.treatment_date),
        expected_cents: cents,
        missing_cents: cents,
        is_charged: treatment.is_refunded === true || collectedRevenueCents(treatment) > 0,
      }]
    })
  })
}

/**
 * How far a work is from a payment, in days. Fewer is better. The same amount, the same work and the same
 * material count as days that are closer, and a lab never goes before a specialist that is the one paid.
 */
function distance({ day, kinds, left }: Payment, open: Open): number {
  const alike = alikeness(kinds, open.kinds)
  const isOther = kinds.size > 0 && alike === 0
  const amount = open.left === left ? 0 : open.left < left ? 10 : 20
  return Math.abs(open.day - day) + amount - alike * 60 + (isOther ? 100_000 : 0)
}

/**
 * Uses one payment. It always takes something from one treatment, and from another one only when at least
 * half of its work fits: somebody who charged a bit more did not pay for part of the next one.
 */
function pay(payment: Payment, candidates: Open[]) {
  // Only of work already done: with a margin of days, last week's payment hid the question about today's work
  const possible = candidates.filter(open => open.day <= payment.day)
  for (let isFirst = true; payment.left > 0; isFirst = false) {
    let best: Open | null = null
    let shortest = Infinity
    for (const open of possible) {
      if (open.left <= 0) continue
      if (!isFirst && (open.left > payment.left * 2 || (payment.kinds.size > 0 && alikeness(payment.kinds, open.kinds) === 0))) continue
      const days = distance(payment, open)
      if (days < shortest) [best, shortest] = [open, days]
    }
    if (!best) return
    const used = Math.min(payment.left, best.left)
    best.left -= used
    if (best.left <= best.line.expected_cents * CLOSE_ENOUGH) best.left = 0
    payment.left -= used
  }
}

/** Every work of the treatments, with what is still missing in the expenses. */
export function outsideLines(rows: OutsideRows): OutsideLine[] {
  const supplies = new Map(rows.supplies.map(supply => [String(supply.id), supply]))
  const opens = new Map<string, Open>(expectedLines(rows).map(line => {
    const { people, kinds } = readWork(supplies.get(line.supply_id)!)
    return [keyOf(line.treatment_id, line.supply_id), { line, left: line.expected_cents, day: dayNumber(line.date), people, kinds }]
  }))

  const people = new Set(rows.supplies.filter(isOutsideWork).flatMap(supply => Array.from(readWork(supply).people)))
  const all = Array.from(opens.values())

  // One that was deleted leaves its payment without a link: it is usually written again with another service
  const known = new Set(rows.treatments.map(({ id, legacyId }) => String(id ?? legacyId)))
  const isLinked = (expense: Row) => Boolean(expense.related_treatment_id) && known.has(String(expense.related_treatment_id))
  // Written down for that very treatment, so it is paid whatever the amount was
  const linked = new Set<OutsideLine>()
  const settle = (open: Open, expense: Row) => {
    linked.add(open.line)
    // An earlier payment without a link keeps its place, or it would go to another treatment
    open.left = Number(expense.outside_before_cents) || 0
  }
  const ofOldRecipes: Row[] = []
  for (const expense of rows.expenses.filter(isLinked)) {
    const open = opens.get(keyOf(expense.related_treatment_id, expense.outside_supply_id))
    if (open) settle(open, expense)
    else ofOldRecipes.push(expense)
  }
  // The recipe has another lab or specialist since then, and that work was paid all the same
  for (const expense of ofOldRecipes) {
    const kinds = readPayment(expense, people)?.kinds ?? new Set<string>()
    const [closest] = all
      .filter(({ line }) => line.treatment_id === String(expense.related_treatment_id) && !linked.has(line))
      .sort((a, b) => alikeness(kinds, b.kinds) - alikeness(kinds, a.kinds)
        || Math.abs(a.left - amountOf(expense)) - Math.abs(b.left - amountOf(expense)))
    if (closest) settle(closest, expense)
  }

  const payments = rows.expenses
    .filter(expense => !isLinked(expense))
    .flatMap(expense => readPayment(expense, people) ?? [])
    .map(payment => ({ ...payment, left: amountOf(payment.expense), day: dayNumber(payment.expense.expense_date) }))
    .sort((a, b) => a.day - b.day)
  const isNamed = ({ words }: { words: Set<string> }) => isNamedIn(words, people)

  // The ones that say who was paid choose first, and only among the work of that person
  for (const payment of payments.filter(isNamed)) pay(payment, all.filter(open => isNamedIn(payment.words, open.people)))
  for (const payment of payments.filter(payment => !isNamed(payment))) pay(payment, all)

  return all.map(({ line, left }) => ({ ...line, missing_cents: linked.has(line) ? 0 : left }))
}

/** What the charged treatments of some dates paid to others, and how much of it nobody wrote down. */
export function summarizeOutsideLines(lines: OutsideLine[], period: { from?: string | null; to?: string | null }): OutsideWorkSummary {
  const charged = lines.filter(({ is_charged, date }) =>
    is_charged && (!period.from || date >= period.from) && (!period.to || date <= period.to))
  const works = new Map<string, OutsideWork>()
  for (const { supply_id, name, missing_cents } of charged) {
    if (missing_cents <= 0) continue
    const work = works.get(supply_id) ?? { name, count: 0, cents: 0 }
    works.set(supply_id, { ...work, count: work.count + 1, cents: work.cents + missing_cents })
  }
  const expected = charged.reduce((sum, line) => sum + line.expected_cents, 0)
  const missing = charged.reduce((sum, line) => sum + line.missing_cents, 0)

  return {
    expected_cents: expected,
    registered_cents: expected - missing,
    missing_cents: missing,
    works: Array.from(works.values()).sort((a, b) => b.cents - a.cents),
  }
}
