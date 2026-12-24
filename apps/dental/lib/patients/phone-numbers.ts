interface PhoneNumber {
  digits: string
  hasPlus: boolean
}

export const LOCAL_DIGITS = 10
const MIN_DIGITS = 7
const MAX_DIGITS = 15

// Until 2019 a cell phone was dialed with 044 or 045 in front, and a long distance call with 01
const OLD_PREFIX = /^(?:01|04[45])(?=\d{10}$)/
// With the code of the country, and the 1 that cell phones had after it
const MEXICO = /^521?\d{10}$/

// Signs nobody sees, which come with a number copied from another app
const INVISIBLE = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g
// What is not part of a number, or the plus where the next one starts
const SEPARATOR = /[^\d\s().+\-\u2010-\u2015\u2212]+|(?=\+)/

const splitPair = (digits: string) =>
  digits.length === 2 * LOCAL_DIGITS ? [digits.slice(0, LOCAL_DIGITS), digits.slice(LOCAL_DIGITS)] : [digits]

/**
 * The numbers of a phone field. It is the only one there is, so people write two in it, or an
 * extension: "55 1234 5678 / 722 123 4567 ext 12". What is too short or too long is not a number.
 */
export function readPhones(text: string | null | undefined): PhoneNumber[] {
  return (text ?? '')
    .replace(INVISIBLE, '')
    .split(SEPARATOR)
    .flatMap((part) => splitPair(part.replace(/\D/g, '')).map((digits) => ({
      digits: digits.replace(OLD_PREFIX, ''),
      hasPlus: part.startsWith('+'),
    })))
    .filter(({ digits }) => digits.length >= MIN_DIGITS && digits.length <= MAX_DIGITS)
}

/** Somebody can be called there: the ten digits of Mexico, or a number with the plus of its country */
export function isFullPhone(text: string): boolean {
  return readPhones(text).some(({ digits, hasPlus }) => {
    if (MEXICO.test(digits)) return true
    return hasPlus ? !digits.startsWith('52') : digits.length === LOCAL_DIGITS
  })
}
