/**
 * How the money of a treatment moves. Everything is integer cents.
 *
 * What is owed is the number that rules. What was paid is the price less what is owed, so both
 * always add up to the price.
 */

interface StartingMoney {
  status: string
  priceCents: number
  paidCents?: number | null
  balanceCents?: number | null
}

/**
 * What a new treatment starts with. One that is done counts as it comes. One that is still ahead starts
 * owing everything but its deposit, because nobody has charged it yet.
 */
export function getStartingMoney({ status, priceCents, paidCents, balanceCents }: StartingMoney) {
  if (status === 'cancelled') return { paidCents: 0, balanceCents: priceCents }
  if (balanceCents !== null && balanceCents !== undefined) {
    return { paidCents: Math.max(0, priceCents - balanceCents), balanceCents }
  }

  const paid = paidCents ?? 0
  // Whoever does not know what is owed sends the whole price as paid, and that is not a deposit
  const isDeposit = status === 'completed' || paid < priceCents
  const startsWith = isDeposit ? paid : 0
  return { paidCents: startsWith, balanceCents: Math.max(0, priceCents - startsWith) }
}
