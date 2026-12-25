/**
 * Work that somebody outside the clinic does and charges for: a dental lab or a specialist.
 *
 * It is captured as one more line of the recipe of a service, so the cost of a treatment has it.
 * The profit only takes away what was registered as an expense, so a payment that nobody wrote
 * down stays in the profit as if the clinic had kept it.
 */
type Row = Record<string, unknown>

export interface OutsideWork {
  name: string
  count: number
  cents: number
}

export interface OutsideWorkSummary {
  /** What the lab and the specialists cost, with the recipes of the services. */
  expected_cents: number
  /** Expenses of the period that pay for that kind of work. */
  registered_cents: number
  /** What is not in the expenses. Never negative: a payment can belong to another month. */
  missing_cents: number
  /** Each kind of work, the most expensive first. */
  works: OutsideWork[]
}

const plain = (...texts: unknown[]) =>
  texts.map(text => String(text ?? '')).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const OUTSIDE_CATEGORY = /laborator|recurso[ _]humano|especialista|specialist/
const LAB = /\b(coronas?|crowns?|puentes?|bridges?|protesis|dentures?|incrusta\w*|inlays?|onlays?|carillas?|veneers?|reparacion|estampado)\b/
const SPECIALIST = /\b(endodonc\w*|endodontic\w*|retratamiento|recubrimiento radicular|exceresis|exeresis|ciru[gj]ia|surgery|consulta|instalacion)\b/
/** Things that are bought for those same treatments: "Fresa para corona", "Cemento para puentes" */
const BOUGHT = /^(fresas?|puntas?|cementos?|kits?|hilos?|cepillos?|hojas?|discos?|limas?|brocas?|agujas?|resinas?|bur|cement|drill)\b/

const costOf = (line: Row, supply: Row) => {
  const portions = Number(supply.portions) || 0
  return portions > 0 ? Math.round((Number(line.qty) || 0) * (Number(supply.price_cents) || 0) / portions) : 0
}

/** A line of a recipe that is somebody's work and not a material that is kept. It is always charged whole. */
export function isOutsideWork(supply: Row): boolean {
  if (OUTSIDE_CATEGORY.test(plain(supply.category, supply.presentation))) return true
  const name = plain(supply.name).trim()
  return (Number(supply.portions) || 1) === 1 && !BOUGHT.test(name) && (LAB.test(name) || SPECIALIST.test(name))
}

const OUTSIDE_PAYMENT = /laborator|\blab_fees\b|especialista|specialist|endodonc|endodontist|ortodonc|orthodontist|cirujan|surgeon|insumo externo/
const OTHER_EXPENSE = /\binsumos?\b(?! externo)|\bmaterial(es)?\b|\bsupplies\b|^(renta|rent)\b/
/** Words of the names that say what the work is and not who does it. */
const COMMON_WORDS = new Set([
  'corona', 'metal', 'porcelana', 'zirconia', 'puente', 'protesis', 'unidad', 'unidades', 'servicio', 'recurso', 'humano',
  'laboratorio', 'consulta', 'brakets', 'brackets', 'instalacion', 'total', 'totales', 'parcial', 'individual', 'reparacion',
  'cirugia', 'cirujia', 'molares', 'endodoncia', 'retratamiento', 'acrilico', 'ganchos', 'resina', 'incrustacion', 'estampado', 'acetato', 'rigido', 'para',
])
const wordsOf = (text: string) => text.split(/[^a-z]+/).filter(word => word.length >= 4 && !COMMON_WORDS.has(word))

const isOtherPurchase = (description: string) => OTHER_EXPENSE.test(description) || BOUGHT.test(description)

/** Whether an expense says that it pays a lab or a specialist. */
export function isOutsidePayment(expense: object): boolean {
  const { description, vendor, category, subcategory, expense_category } = expense as Row
  return !isOtherPurchase(plain(description).trim())
    && OUTSIDE_PAYMENT.test(plain(description, vendor, category, subcategory, expense_category))
}

/** The same, and also the ones that name the work or somebody of the recipes. */
function paysOutsideWork(expense: Row, people: Set<string>): boolean {
  const description = plain(expense.description).trim()
  if (isOtherPurchase(description)) return false
  return isOutsidePayment(expense)
    || LAB.test(description)
    || wordsOf(plain(description, expense.vendor)).some(word => people.has(word))
}

export function summarizeOutsideWork(input: {
  /** Completed treatments of the period. A refunded one was paid to the lab all the same. */
  treatments: Row[]
  /** Expenses of the period. */
  expenses: Row[]
  recipes: Row[]
  supplies: Row[]
}): OutsideWorkSummary {
  const outside = new Map(input.supplies.filter(isOutsideWork).map(supply => [String(supply.id), supply]))
  const recipeOf = new Map<string, Row[]>()
  for (const line of input.recipes) {
    if (!outside.has(String(line.supply_id))) continue
    const service = String(line.service_id)
    recipeOf.set(service, [...(recipeOf.get(service) ?? []), line])
  }

  const works = new Map<string, OutsideWork>()
  for (const treatment of input.treatments) {
    // Its cost was saved that day. The recipe is the one of today, so it can not weigh more than that
    let left = Number(treatment.variable_cost_cents) || 0
    for (const line of recipeOf.get(String(treatment.service_id)) ?? []) {
      const supply = outside.get(String(line.supply_id))!
      const cents = Math.min(left, costOf(line, supply))
      if (cents <= 0) continue
      left -= cents
      const work = works.get(String(supply.id)) ?? { name: String(supply.name ?? '').trim(), count: 0, cents: 0 }
      works.set(String(supply.id), { ...work, count: work.count + 1, cents: work.cents + cents })
    }
  }

  const people = new Set(Array.from(outside.values()).flatMap(supply => wordsOf(plain(supply.name, supply.presentation))))
  const expected = Array.from(works.values()).reduce((sum, work) => sum + work.cents, 0)
  const registered = input.expenses
    .filter(expense => paysOutsideWork(expense, people))
    .reduce((sum, expense) => sum + (Number(expense.amount_cents) || 0), 0)

  return {
    expected_cents: expected,
    registered_cents: registered,
    missing_cents: Math.max(0, expected - registered),
    works: Array.from(works.values()).sort((a, b) => b.cents - a.cents),
  }
}
