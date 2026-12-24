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

/** Whatever did not take place. A patient who did not show up is seen as cancelled too */
export const isCancelledStatus = (status: string | null | undefined): boolean =>
  status === 'cancelled' || status === 'no_show'

interface DoneTreatment {
  status: string | null | undefined
  priceCents: number
  /** Today, in the catalog. Nothing when its service has no price, or is not there anymore */
  catalogCents?: number | null
}

/**
 * Done for nothing, although the catalog does not give it for free. It is a courtesy or a price that
 * somebody forgot, and only a person knows which.
 */
export const mayLackPrice = ({ status, priceCents, catalogCents }: DoneTreatment): boolean =>
  status === 'completed' && priceCents <= 0 && catalogCents !== 0

/** Why the credit of a patient moves. The sign of the amount says whether it goes in or out */
export type CreditKind =
  /** A cancelled treatment left what was paid */
  | 'cancelled'
  /** It was opened again and took it back */
  | 'reactivated'
  /** The price went below what was paid */
  | 'price_lowered'
  | 'used'
  /** What was used is not paid anymore, because somebody corrected it */
  | 'unused'
  /** Given back to the patient */
  | 'returned'

export interface CreditMovement {
  kind: CreditKind
  cents: number
}

export interface TreatmentMoney {
  status: string
  priceCents: number
  paidCents: number
  /** The part of what was paid that came from the credit of the patient */
  creditUsedCents: number
  /** What cancelling it left in the credit of the patient */
  creditLeftCents: number
}

export interface MoneyChange {
  status?: string
  priceCents?: number
  /** What is owed afterwards, when whoever saves it says so */
  balanceCents?: number
  /** What happened with the money that was paid and has no place in the treatment anymore */
  answer?: 'returned' | 'credit'
  /** The part of what is charged now that comes from the credit of the patient */
  creditCents?: number
  /** Opens it again without what it left in the credit */
  withoutCredit?: boolean
}

export type MoneyPlan =
  /** Nobody has said what happened with this money */
  | { unansweredCents: number }
  | {
      money: TreatmentMoney
      credits: CreditMovement[]
      /** A treatment that is done is not cancelled when its money is given back: it is refunded */
      isRefund: boolean
    }

/**
 * What a change does to the money of a treatment and to the credit of its patient. Nothing of what was
 * paid disappears: it stays in the treatment, goes to the credit, or somebody says that it was given back.
 */
export function planMoneyChange(saved: TreatmentMoney, change: MoneyChange): MoneyPlan {
  const status = change.status ?? saved.status
  const priceCents = change.priceCents ?? saved.priceCents
  const wasCancelled = isCancelledStatus(saved.status)
  const credits: CreditMovement[] = []
  const add = (kind: CreditKind, cents: number) => cents !== 0 && credits.push({ kind, cents })
  const plan = (paidCents: number, creditUsedCents: number, creditLeftCents: number): MoneyPlan =>
    ({ money: { status, priceCents, paidCents, creditUsedCents, creditLeftCents }, credits, isRefund: false })

  const isCancelled = isCancelledStatus(status)
  if (isCancelled && !wasCancelled) {
    const leaves = saved.paidCents
    if (leaves > 0 && !change.answer) return { unansweredCents: leaves }
    if (change.answer === 'returned' && leaves > 0 && saved.status === 'completed') {
      return { money: saved, credits: [], isRefund: true }
    }
    add('cancelled', leaves)
    if (change.answer === 'returned') add('returned', -leaves)
    return plan(0, 0, change.answer === 'credit' ? leaves : 0)
  }

  let { paidCents, creditUsedCents } = saved
  if (wasCancelled && !isCancelled && saved.creditLeftCents > 0 && !change.withoutCredit) {
    // As far as it is needed, when somebody says what is owed afterwards
    paidCents = creditUsedCents = usableCredit(saved.creditLeftCents, priceCents - (change.balanceCents ?? 0))
    add('reactivated', -paidCents)
  }

  const leftOver = paidCents - priceCents
  if (leftOver > 0) {
    if (!change.answer) return { unansweredCents: leftOver }
    add('price_lowered', leftOver)
    if (change.answer === 'returned') add('returned', -leftOver)
    paidCents = priceCents
    creditUsedCents = Math.min(creditUsedCents, paidCents)
  }
  // One that stays cancelled is not charged. Those from before the credit existed still have what was paid
  if (isCancelled) return plan(paidCents, creditUsedCents, saved.creditLeftCents)

  if (change.balanceCents !== undefined) {
    const nowPaid = Math.max(0, priceCents - change.balanceCents)
    // Never more credit than what is being charged
    const nowUsed = usableCredit(change.creditCents ?? 0, nowPaid - paidCents)
    add('used', -nowUsed)
    creditUsedCents += nowUsed
    paidCents = nowPaid
    add('unused', Math.max(0, creditUsedCents - paidCents))
    creditUsedCents = Math.min(creditUsedCents, paidCents)
  }

  return plan(paidCents, creditUsedCents, 0)
}

/** What a patient has in favor. It is never written down: it is what its movements add up to */
export const sumCredit = (movements: Array<{ amount_cents?: number | null }>): number =>
  movements.reduce((total, { amount_cents }) => total + Math.round(Number(amount_cents ?? 0)), 0)

/** How much a change takes from the credit in one of the ways it can, in positive */
export const creditTaken = (credits: CreditMovement[], kind: 'reactivated' | 'used'): number =>
  Math.abs(sumCredit(credits.filter((credit) => credit.kind === kind).map(({ cents }) => ({ amount_cents: cents }))))

/** What can be used of a credit: never more than there is, nor more than what is charged */
export const usableCredit = (creditCents: number, owedCents: number): number =>
  Math.max(0, Math.min(creditCents, owedCents))
