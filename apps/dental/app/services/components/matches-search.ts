import { normalizeText } from '@/lib/ai/data-tools/values'

/** True when every word of the search is in some of the texts, without looking at accents or capital letters. */
export function matchesSearch(search: string, ...texts: Array<string | null | undefined>): boolean {
  const text = texts.map(normalizeText).join(' ')
  return normalizeText(search).split(/\s+/).every((word) => text.includes(word))
}
