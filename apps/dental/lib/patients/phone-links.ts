/** Links to call a patient or to write to them, from a phone typed in any way */

import { LOCAL_DIGITS, readPhones } from './phone-numbers'

const MEXICO_CODE = '52'

type Phone = string | null | undefined

/** The first one that is not missing the area */
const getMainPhone = (phone: Phone) => {
  const phones = readPhones(phone)
  return phones.find(({ digits }) => digits.length >= LOCAL_DIGITS) ?? phones[0]
}

/** A plus in front of a local number makes the phone look for a country that is not there */
export function getTelHref(phone: Phone): string | null {
  const main = getMainPhone(phone)
  return main ? `tel:${main.hasPlus || main.digits.length > LOCAL_DIGITS ? '+' : ''}${main.digits}` : null
}

/** WhatsApp only finds numbers written with their country code */
export function getWhatsAppHref(phone: Phone, message?: string): string | null {
  const main = getMainPhone(phone)
  if (!main || main.digits.length < LOCAL_DIGITS) return null
  const number = main.digits.length === LOCAL_DIGITS && !main.hasPlus ? `${MEXICO_CODE}${main.digits}` : main.digits
  return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`
}
