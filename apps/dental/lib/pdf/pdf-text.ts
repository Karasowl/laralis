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
  '➡': '->', '⏩': '->', '⬅': '<-', '⏪': '<-',
  '′': "'", '″': '"', '✓': '•', '✔': '•', '‣': '•', '⁃': '•',
  '➕': '+', '✚': '+', '➖': '-', '➗': '÷',
  // A cross stays a cross. "NO" would say the opposite before "Suspender"
  '✖': '×', '✕': '×', '✗': '×', '✘': '×', '☓': '×', '☒': '×', '❌': '×', '❎': '×', '🚫': '×', '⛔': '×', '🛑': '×',
  'α': 'alfa', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta',
  'Ł': 'L', 'ł': 'l', 'Đ': 'D', 'đ': 'd', 'ı': 'i',
}

const WORDS: Record<string, string> = { '≥': 'mayor o igual a', '≤': 'menor o igual a', '≠': 'distinto de' }

const ACCENTS = /[\u0300-\u036f]/g
const INVISIBLE = /[\x00-\x08\x0e-\x1f\x7f-\x9f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\u20e3\ufe00-\ufe0f\ufeff]/
const FIRST_EMOJI = 0x1f000

/**
 * Squares, circles and triangles begin the lines of a list, and so do the four signs of the lists of Word.
 * A triangle or an arrow that points up or down may mean more or less, so it is not one of these.
 */
const BULLET = /[\u25a0-\u25b1\u25b6-\u25bb\u25c0-\u25ff\uf0a7\uf0b7\uf0d8\uf0fc]/
const ARROW = /[\u2794\u2798-\u27af\u27b1-\u27be]/
const UP_OR_DOWN = '🔺🔻🔼🔽'

/** Emojis, also the clocks */
const isDecoration = (char: string) =>
  /[\u231a\u231b\u23ed-\u23f3\u23f8-\u23fa\u2600-\u27bf\u2b12-\u2b2f\u2b50-\u2b59]/.test(char) ||
  ((char.codePointAt(0) ?? 0) >= FIRST_EMOJI && !UP_OR_DOWN.includes(char))

/** Where a decoration was, until it is known what it had around */
const GAP = '\ue000'

/** Without its emoji, "1💊3 veces" would be "13 veces" */
const closeGaps = (text: string) => text.replace(/ ?\ue000[ \ue000]*/g, (gap, at: number) => {
  const before = text.charAt(at - 1)
  const after = text.slice(at + gap.length, at + gap.length + 2)
  if (/^[\n(¿¡]?$/.test(before) || /^(\n|$|[.,;:!?)](?!\d))/.test(after)) return ''
  return /\d/.test(before) && /^\d/.test(after) ? ' • ' : ' '
})

/** Numbers in a square or a circle, like 1️⃣, 🔟, ① and ❶. The two of 1️⃣2️⃣ are a 12 */
const DRAWN_NUMBERS =
  /(\d?)((?:\d\ufe0f?\u20e3)+|🔟|[\u2460-\u2473\u2488-\u249b\u24ea\u2776-\u2793\u3251-\u325f\u32b1-\u32bf])( *)/g

function readDrawnNumber(sign: string): string {
  if (sign === '🔟') return '10'
  // ❶ and the ones after it do not say which number they are, but they come in order, from 1 to 10 three times
  const place = sign.charCodeAt(0) - 0x2776
  return place >= 0 && place < 30 ? String((place % 10) + 1) : sign.normalize('NFKD').replace(/\D/g, '')
}

/** They begin the lines of a list, and the next thing may be a dose: ①2 tabletas is not 12 */
const writeDrawnNumbers = (text: string) =>
  text.replace(DRAWN_NUMBERS, (match, digit: string, sign: string, spaces: string, at: number) => {
    const after = text.slice(at + match.length, at + match.length + 3)
    const isDigit = /^\d(?!\ufe0f?\u20e3)/.test(after)
    const separator = isDigit ? '. ' : spaces || (/^[\s.,;:!?)/-]|^$/.test(after) ? '' : ' ')
    return `${digit && `${digit} `}${readDrawnNumber(sign)}${separator}`
  })

function toPrintable(char: string): string {
  if (PRINTABLE.test(char)) return char
  if (char in REPLACEMENTS) return REPLACEMENTS[char]
  if (INVISIBLE.test(char)) return ''
  if (BULLET.test(char)) return '•'
  if (ARROW.test(char)) return '->'
  if (isDecoration(char)) return GAP
  if (/\s/.test(char)) return ' '
  const plain = char.normalize('NFKD').replace(ACCENTS, '')
  // A question mark is seen. A missing letter is not
  return plain === char ? '?' : Array.from(plain, toPrintable).join('')
}

/** What the PDF prints of a value, or '' when there is nothing to print */
export function toPdfText(value: unknown): string {
  const text = writeDrawnNumbers(String(value ?? '').normalize('NFC'))
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/(\d)(?=[⅐-⅞])/g, '$1 ') // 2⅓ is not 21/3
    .replace(/[⁰⁴-⁹⁺⁻]+/g, '^$&') // 10⁴ is not 104
    .replace(/ *([≥≤≠]) */g, (_, sign: string) => ` ${WORDS[sign]} `)
  return closeGaps(Array.from(text, toPrintable).join('')).trim()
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
