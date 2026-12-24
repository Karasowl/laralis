import type { ReactNode } from 'react'

/** Width of a bold amount in ems, a little over what the letters of phones and computers take. */
function widthInEms(amount: string): number {
  return Array.from(amount).reduce((sum, char) => {
    if (/[.,\s]/.test(char)) return sum + 0.28
    return sum + (/[\d$+-]/.test(char) ? 0.66 : 1)
  }, 0)
}

/** Biggest letter that keeps an amount in one line. A text such as "Not available" may take two. */
export function oneLineSize(amount: string): string | undefined {
  return /\d/.test(amount) ? `min(1em, ${(100 / widthInEms(amount)).toFixed(2)}cqi)` : undefined
}

/**
 * An amount that never breaks in two lines, where "$1,250,000.00" reads as two numbers.
 * When it does not fit its letter gets smaller, and a digit is never cut.
 */
export function FitAmount({ amount, children }: {
  amount: string
  /** Goes next to the amount, and may take the line below. */
  children?: ReactNode
}) {
  return (
    <span className="block [container-type:inline-size]">
      <span style={{ fontSize: oneLineSize(amount) }}>{amount}</span>
      {children}
    </span>
  )
}
