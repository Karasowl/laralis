import { useState } from 'react'
import { mutate } from 'swr'

/**
 * Applies a change that was just saved to the lists already on screen. Whoever saved goes on
 * right away, without waiting for the whole list to come again nor seeing what was there before.
 */
export function changeCachedLists<Row>(endpoint: string, change: (rows: Row[]) => Row[]) {
  return mutate(
    (key) => typeof key === 'string' && key.split('?')[0] === endpoint,
    (list: { data?: Row[] } | undefined) =>
      Array.isArray(list?.data) ? { ...list, data: change(list.data) } : list,
    { revalidate: false }
  )
}

/**
 * `names` says which name of the list goes with each id, like `{ patient_id: 'patient' }`. When
 * the id changes, the name on screen is of somebody else until the list comes again.
 */
export function withSavedRow<Row extends { id: string }>(
  rows: Row[],
  id: string,
  saved: Partial<Row> | undefined,
  names: Partial<Record<keyof Row, keyof Row>> = {}
): Row[] {
  if (!saved) return rows

  return rows.map((row) => {
    if (row.id !== id) return row
    const next = { ...row, ...saved }
    for (const [idField, name] of Object.entries(names) as [keyof Row, keyof Row][]) {
      if ((next[idField] ?? null) !== (row[idField] ?? null)) delete next[name]
    }
    return next
  })
}

export const withoutRow = <Row extends { id: string }>(rows: Row[], id: string) =>
  rows.filter((row) => row.id !== id)

interface ListState {
  response: unknown
  loading: boolean
  isValidating: boolean
}

/**
 * True when what was asked for could not be read. The shared hook does not say it: it keeps the
 * list before on screen, and that one would pass for the answer. `asked` names the clinic and the filters.
 */
export function useLoadFailed({ response, loading, isValidating }: ListState, asked: string): boolean {
  const isIdle = !loading && !isValidating
  const [answered, setAnswered] = useState<{ asked: string; response: unknown }>()
  if (isIdle && response !== answered?.response) setAnswered({ asked, response })
  return isIdle && answered?.asked !== asked
}
