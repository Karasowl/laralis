/**
 * Two people can have the same notes open at once, and saving the second ones would erase what the
 * first person wrote. The form sends what it had when it was opened, and the server compares.
 */

type Row = Record<string, any>

/** On screen, what is missing and what is empty look the same */
const read = (value: unknown) => String(value ?? '').trim()

/** The changes, with what those texts said when the form was opened */
export function withSeen<Changes extends object, Values extends object>(
  changes: Changes,
  opened: Values,
  texts: (keyof Values)[]
): Changes & { seen?: Partial<Values> } {
  const touched = texts.filter((field) => field in changes)
  if (touched.length === 0) return changes
  return { ...changes, seen: Object.fromEntries(touched.map((field) => [field, opened[field]])) as Partial<Values> }
}

/**
 * What the texts to change say now, when it is neither what this person saw nor what they save.
 * Null when nobody touched them, or when the request does not say what was seen.
 */
export function findChanged(current: Row, seen: Row | null | undefined, changes: Row): Record<string, string> | null {
  const changed = Object.keys(seen ?? {}).filter((field) =>
    changes[field] !== undefined &&
    ![seen?.[field], changes[field]].some((text) => read(text) === read(current[field])))
  return changed.length > 0 ? Object.fromEntries(changed.map((field) => [field, String(current[field] ?? '')])) : null
}
