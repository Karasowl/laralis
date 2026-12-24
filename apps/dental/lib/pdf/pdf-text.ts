/**
 * The prescription is printed with the letters every PDF reader brings. They cover Spanish and
 * little else, and a sign they do not have comes out as another one or disappears: "5‑7 días"
 * pasted from Word was printed "57 días", and "5 μg" was printed "5 ¼g".
 */
const PRINTABLE = /^[\n\x20-\x7e\xa1-\xac\xae-\xffŒœŠšŸŽžƒˆ˜–—‘’‚“”„†‡•…‰‹›€™]$/

const REPLACEMENTS: Record<string, string> = {
  '\u03bc': '\u00b5', // the Greek letter and the micro sign look the same
  '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2212': '-', '\u2015': '—', // hyphens and minus
  '\u2044': '/', '\u2215': '/', // the bar of a fraction
  '≈': '~', '→': '->', '←': '<-', '⇒': '=>', '⇨': '->', '↔': '<->',
  '′': "'", '″': '"', '✓': '•', '✔': '•', '‣': '•', '⁃': '•',
  '✗': 'NO', '✘': 'NO', '❌': 'NO', '🚫': 'NO', '⛔': 'NO',
  'α': 'alfa', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta',
  'Ł': 'L', 'ł': 'l', 'Đ': 'D', 'đ': 'd', 'ı': 'i',
}

const WORDS: Record<string, string> = { '≥': 'mayor o igual a', '≤': 'menor o igual a', '≠': 'distinto de' }

const ACCENTS = /[\u0300-\u036f]/g
const INVISIBLE = /[\x00-\x08\x0e-\x1f\x7f-\x9f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff]/
const FIRST_EMOJI = 0x1f000

/** Squares, circles and triangles begin the lines of a list, but one that points up or down may mean more or less */
const BULLET = /[\u25a0-\u25b1\u25b6-\u25bb\u25c0-\u25ff]/

/** Emojis, also the clocks and the square around the number in 1️⃣ */
const isDecoration = (char: string) =>
  INVISIBLE.test(char) || /[\u20e3\u231a\u231b\u23e9-\u23fa\u2600-\u27bf\u2b00-\u2bff]/.test(char) ||
  (char.codePointAt(0) ?? 0) >= FIRST_EMOJI

function toPrintable(char: string): string {
  if (PRINTABLE.test(char)) return char
  if (char in REPLACEMENTS) return REPLACEMENTS[char]
  if (BULLET.test(char)) return '•'
  if (isDecoration(char)) return ''
  if (/\s/.test(char)) return ' '
  const plain = char.normalize('NFKD').replace(ACCENTS, '')
  // A question mark is seen. A missing letter is not
  return plain === char ? '?' : Array.from(plain, toPrintable).join('')
}

/** What the PDF prints of a value, or '' when there is nothing to print */
export function toPdfText(value: unknown): string {
  const text = String(value ?? '')
    .normalize('NFC')
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/(\d)(?=[⅐-⅞])/g, '$1 ') // 2⅓ is not 21/3
    .replace(/[⁰⁴-⁹⁺⁻]+/g, '^$&') // 10⁴ is not 104
    .replace(/ *([≥≤≠]) */g, (_, sign: string) => ` ${WORDS[sign]} `)
  return Array.from(text, toPrintable).join('').trim()
}

const LONGEST_WORD = 30
const PART_OF_WORD = /[^]{1,10}/g

/** Spanish words stay whole, the library breaks them with English rules. An address on the web may not fit */
export function splitLongWord(word: string): string[] {
  return word.length > LONGEST_WORD ? word.match(PART_OF_WORD) ?? [word] : [word]
}

// Counted long, so a piece takes less than half a page whatever is written in it
const PIECE_LINES = 15
const LINE_LENGTH = 80
const PIECE_LENGTH = PIECE_LINES * LINE_LENGTH
const PARTS_OF_PARAGRAPH = new RegExp(`[^]{1,${PIECE_LENGTH}}(?:\\s|$)|[^]{${PIECE_LENGTH}}`, 'g')

/**
 * Pieces of a long text that can each be printed whole. When the library cuts a block between
 * two pages by itself, it can print one line over another or lose the end.
 */
export function splitIntoPieces(text: string): string[] {
  const pieces: string[][] = []
  let room = 0
  for (const part of text.split('\n').flatMap((paragraph) => paragraph.match(PARTS_OF_PARAGRAPH) ?? [''])) {
    const lines = Math.max(1, Math.ceil(part.length / LINE_LENGTH))
    if (lines > room) {
      pieces.push([])
      room = PIECE_LINES
    }
    pieces[pieces.length - 1].push(part)
    room -= lines
  }
  return pieces.map((piece) => piece.join('\n').trim())
}
