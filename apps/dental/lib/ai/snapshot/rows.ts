/** Rows as the data loader returns them, and the few conversions every calculation needs. */

export type Row = Record<string, unknown>

/** Amount in cents, or 0 when the column is empty */
export const cents = (value: unknown): number => Math.round(Number(value) || 0)

export const round2 = (value: number): number => Math.round(value * 100) / 100

/** Calendar day of a treatment or expense. Both are saved as plain YYYY-MM-DD dates */
export const dayOf = (value: unknown): string => String(value ?? '').slice(0, 10)
