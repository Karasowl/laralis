/**
 * Two people can have the same notes open at once, and saving the second ones would erase what the
 * first person wrote. The form sends what it knows that may be saved, and the server compares.
 */

type Row = Record<string, any>

/** On screen, what is missing and what is empty look the same */
const read = (value: unknown) => String(value ?? '').trim()

/**
 * The changes, with what those texts may say in the server: more than one thing when an answer got lost.
 * `always` goes with any change, like whose prescription it is: the dose was meant for that person.
 */
export function withSeen<Changes extends object, Values extends object>(
  changes: Changes,
  maybeSaved: Values[],
  texts: (keyof Values)[],
  always: (keyof Values)[] = []
): Changes & { seen?: Partial<Values>[] } {
  const compared = [...always, ...texts.filter((field) => field in changes)]
  if (compared.length === 0 || Object.keys(changes).length === 0) return changes
  const seen = maybeSaved.map((saved) => Object.fromEntries(compared.map((field) => [field, saved[field]])))
  return { ...changes, seen: seen as Partial<Values>[] }
}

/**
 * What says now each thing that was seen, when it is neither that nor what this person saves.
 * Null when nobody touched them, or when the request does not say what was seen.
 */
export function findChanged(current: Row, seen: unknown, changes: Row): Record<string, string> | null {
  const known: Row[] = Array.isArray(seen) ? seen.filter((texts) => texts && typeof texts === 'object') : []
  const fields = Array.from(new Set(known.flatMap(Object.keys)))
  const changed = fields.filter((field) =>
    ![...known, changes].some((texts) => texts[field] !== undefined && read(texts[field]) === read(current[field])))
  return changed.length > 0 ? Object.fromEntries(changed.map((field) => [field, String(current[field] ?? '')])) : null
}
