import { z } from 'zod'

/** An empty box is a missing amount, not a zero */
const emptyIsMissing = (value: unknown) => (value === null || value === '' ? NaN : value)

/** Money in whole cents, as every treatment route receives it */
export const centsSchema = z.preprocess(emptyIsMissing, z.coerce.number().int().nonnegative())
