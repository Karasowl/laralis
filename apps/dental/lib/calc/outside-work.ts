/**
 * Work that somebody outside the clinic does and charges for: a dental lab or a specialist.
 *
 * It is captured as one more line of the recipe of a service, so the cost of a treatment has it.
 * Here is how to tell it from the materials, and its payments from other expenses. What each
 * treatment still has without a payment is in outside-lines.ts.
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
  /** The part of it that is in the expenses, of any date. */
  registered_cents: number
  /** The part that nobody wrote down. The profit takes it away too. */
  missing_cents: number
  /** What nobody wrote down, by kind of work and the most expensive first. */
  works: OutsideWork[]
}

const plain = (...texts: unknown[]) =>
  texts.map(text => String(text ?? '')).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const OUTSIDE_CATEGORY = /laborator|recurso[ _]humano|especialista|specialist/
const LAB = /\b(coronas?|crowns?|puentes?|bridges?|protesis|dentures?|incrusta\w*|inlays?|onlays?|carillas?|veneers?|reparacion|estampado)\b/
const SPECIALIST = /\b(endodonc\w*|endodontic\w*|retratamiento|recubrimiento radicular|exceresis|exeresis|ciru[gj]ia|surgery|consulta|instalacion)\b/
/** Things that are bought for those same treatments: "Fresa para corona", "Cemento para puentes" */
const BOUGHT = /^(fresas?|puntas?|cementos?|kits?|hilos?|cepillos?|hojas?|discos?|limas?|brocas?|agujas?|resinas?|bur|cement|drill)\b/

/** What a line of a recipe costs each time. */
export const costOf = (line: Row, supply: Row) => {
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

const SHORT_WORDS = new Set(['dra', 'del', 'los', 'las', 'una', 'uno', 'dos', 'sus', 'mas'])
/** "Cirugía con Leo": too short for a name anywhere else, and people do write it there. */
const nicknameOf = (text: string) => (text.match(/\bcon ([a-z]{3})\b/)?.slice(1) ?? []).filter(word => !SHORT_WORDS.has(word))

/** Whether an expense names one of those people. A nickname is also the start of the whole name. */
export const isNamedIn = (words: Set<string>, people: Set<string>) =>
  Array.from(people).some(person => words.has(person) || (person.length === 3 && Array.from(words).some(word => word.startsWith(person))))

const isOtherPurchase = (description: string) => OTHER_EXPENSE.test(description) || BOUGHT.test(description)

/** Whether an expense says that it pays a lab or a specialist. */
export function isOutsidePayment(expense: object): boolean {
  const { description, vendor, category, subcategory, expense_category, related_treatment_id } = expense as Row
  if (related_treatment_id) return true
  return !isOtherPurchase(plain(description).trim())
    && OUTSIDE_PAYMENT.test(plain(description, vendor, category, subcategory, expense_category))
}

const SAYS_LAB = /laborator|\blab_fees\b/
const SAYS_SPECIALIST = /recurso[ _]humano|especialista|specialist|endodonc|endodontist|ortodonc|orthodontist|cirujan|surgeon/
const MATERIAL = /\b(zirconia|metal|porcelana|acrilico|valplast|resina|disilicato|emax)\b/g
const workWord = (match: RegExpMatchArray | null) => match ? [match[0].replace(/e?s$/, '')] : []

/** Whether it is of a lab or of a specialist, what was done and with what. Empty when it does not say. */
function kindsOf(text: string): Set<string> {
  const lab = workWord(text.match(LAB))
  const specialist = workWord(text.match(SPECIALIST))
  return new Set([
    ...(lab.length > 0 || SAYS_LAB.test(text) ? ['lab', ...lab, ...(text.match(MATERIAL) ?? [])] : []),
    ...(specialist.length > 0 || SAYS_SPECIALIST.test(text) ? ['specialist', ...specialist] : []),
  ])
}

/** Who does a line of a recipe, and of what kind it is. */
export const readWork = (supply: Row) => ({
  people: new Set([...wordsOf(plain(supply.name, supply.presentation)), ...nicknameOf(plain(supply.name, supply.presentation))]),
  kinds: kindsOf(plain(supply.name, supply.category, supply.presentation)),
})

/**
 * An expense that pays a lab or a specialist, with the names and the work that it says. It counts when
 * it says so, and also when it names the work or somebody of the recipes.
 */
export function readPayment<T extends Row>(expense: T, people: Set<string>) {
  const description = plain(expense.description).trim()
  if (!expense.related_treatment_id && isOtherPurchase(description)) return null
  const words = new Set(wordsOf(plain(description, expense.vendor)))
  const isPayment = isOutsidePayment(expense) || LAB.test(description) || isNamedIn(words, people)
  return isPayment
    ? { expense, words, kinds: kindsOf(plain(description, expense.vendor, expense.category, expense.subcategory, expense.expense_category)) }
    : null
}
