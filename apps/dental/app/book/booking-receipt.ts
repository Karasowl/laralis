/**
 * What the confirmation shows after a reload. It stays in this tab until it is closed and
 * holds no personal data, only whether the person left a way to be reached.
 */

export type BookingContact = 'phone' | 'email' | 'both' | 'none'

export interface BookingReceipt {
  service: string
  /** YYYY-MM-DD */
  date: string
  /** HH:MM */
  time: string
  contact: BookingContact
  clinicName: string
  clinicAddress: string | null
  clinicPhone: string | null
  clinicMessage: string | null
}

const storageKey = (bookingId: string) => `laralis.booking.${bookingId}`

export function getContact({ phone, email }: { phone: string; email: string }): BookingContact {
  if (phone && email) return 'both'
  if (phone) return 'phone'
  return email ? 'email' : 'none'
}

/** Some private windows refuse to keep anything. The request is already sent, so that is fine */
export function saveReceipt(bookingId: string, receipt: BookingReceipt): void {
  try {
    window.sessionStorage.setItem(storageKey(bookingId), JSON.stringify(receipt))
  } catch {}
}

export function readReceiptText(bookingId: string): string | null {
  try {
    return window.sessionStorage.getItem(storageKey(bookingId))
  } catch {
    return null
  }
}

export function parseReceipt(text: string | null): BookingReceipt | null {
  try {
    return text ? (JSON.parse(text) as BookingReceipt) : null
  } catch {
    return null
  }
}
