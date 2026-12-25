import { createHash } from 'crypto'

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i

/**
 * Id for what a form saves. A form sent again after losing the connection gives the same id, so
 * it finds what it already saved instead of saving it twice. The clinic goes first among the
 * parts: an id never reaches a row of another one. A form that names itself badly, or not at
 * all, gets a new id every time.
 */
export function idFromRequest(clinicId: string, requestId: unknown, ...parts: Array<string | number>): string {
  if (typeof requestId !== 'string' || !UUID.test(requestId)) return crypto.randomUUID()

  const hash = createHash('sha256').update([clinicId, requestId, ...parts].join(':')).digest('hex')
  return [hash.slice(0, 8), hash.slice(8, 12), `4${hash.slice(13, 16)}`, `8${hash.slice(17, 20)}`, hash.slice(20, 32)].join('-')
}

/** An earlier try of the same form was saved, and somebody changed it since. Saving again would undo that */
export function wasChangedSinceSaved(row: Record<string, unknown> | null | undefined): boolean {
  return Boolean(row) && row?.updated_at !== row?.created_at
}
