/**
 * Longest text of each request. The voice is made about twice as fast as it sounds, so the first
 * piece is short to be heard soon, and each one is ready before the one before it ends.
 */
const PART_LIMITS = [100, 200, 400]

/** How to say an amount. The voice service reads the sign $ as dollars */
export interface SpokenMoney {
  amount: (whole: string, cents?: string) => string
  minus: string
}

const AMOUNT = /([-−])?\$\s?([-−])?(\d[\d,]*)(?:\.(\d{2}))?(?!\d)/g

/** What to read aloud from an answer: its words, without the symbols that only give format */
export function speechText(markdown: string, money?: SpokenMoney): string {
  const said = money
    ? markdown.replace(AMOUNT, (_match, before, after, digits: string, cents?: string) => {
        // The comma after an amount belongs to the sentence
        const whole = digits.replace(/,+$/, '')
        const amount = money.amount(whole, cents === '00' ? undefined : cents) + digits.slice(whole.length)
        return before || after ? `${money.minus} ${amount}` : amount
      })
    : markdown
  return said
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .split('\n')
    .map((line) => {
      const text = line.trim()
      // The line under the header of a table
      if (/^\|?[\s:|-]+\|?$/.test(text)) return ''
      const cells = text.startsWith('|') ? text.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()) : null
      return (cells ? cells.filter(Boolean).join(', ') : text)
        .replace(/^(#{1,6}|>|[-*+]|\d+\.)\s+/, '')
        .replace(/\\([\\`*_{}[\]<>#|~])/g, '$1')
        .replace(/(\*\*|__|~~|`)/g, '')
        .replace(/(^|\s)[*_](\S(?:.*?\S)?)[*_](?=\s|[.,:;!?]|$)/g, '$1$2')
        .replace(/→/g, ', ')
        .trim()
    })
    .filter(Boolean)
    .map((line) => (/[.!?:,;]$/.test(line) ? line : `${line}.`))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Cuts the text where a person would breathe, in pieces the voice service accepts */
export function speechParts(text: string, limits = PART_LIMITS): string[] {
  const parts: string[] = []
  let rest = text.trim()
  for (;;) {
    const max = limits[Math.min(parts.length, limits.length - 1)]
    if (rest.length <= max) break
    const room = rest.slice(0, max)
    const sentence = Math.max(room.lastIndexOf('. '), room.lastIndexOf('? '), room.lastIndexOf('! '))
    const comma = room.lastIndexOf(', ')
    const space = room.lastIndexOf(' ')
    const cut = sentence > 0 ? sentence + 1 : comma > 0 ? comma + 1 : space > 0 ? space : max
    parts.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  return rest ? [...parts, rest] : parts
}
