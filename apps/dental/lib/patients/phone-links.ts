/** Links to call a patient or to write to them, from a phone typed in any way */

const MEXICO_CODE = '52'
const LOCAL_DIGITS = 10

type Phone = string | null | undefined

// Until 2019 a cell phone was dialed with 044 or 045 in front, and a long distance call with 01
const OLD_PREFIX = /^(?:01|04[45])(?=\d{10}$)/

const readPhone = (phone: Phone) => ({
  digits: (phone ?? '').replace(/\D/g, '').replace(OLD_PREFIX, ''),
  hasPlus: (phone ?? '').trim().startsWith('+'),
})

/** A plus in front of a local number makes the phone look for a country that is not there */
export function getTelHref(phone: Phone): string | null {
  const { digits, hasPlus } = readPhone(phone)
  if (!digits) return null
  return `tel:${hasPlus || digits.length > LOCAL_DIGITS ? '+' : ''}${digits}`
}

/** WhatsApp only finds numbers written with their country code */
export function getWhatsAppHref(phone: Phone, message?: string): string | null {
  const { digits, hasPlus } = readPhone(phone)
  if (digits.length < LOCAL_DIGITS) return null
  const number = digits.length === LOCAL_DIGITS && !hasPlus ? `${MEXICO_CODE}${digits}` : digits
  return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`
}
