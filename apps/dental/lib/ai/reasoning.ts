/**
 * The reasoning that the person can open under an answer. The model writes it for itself, often in
 * English, so it is asked for in the person's language and hidden when it does not come that way.
 */
const NOTES: Record<string, string> = {
  es: 'Piensa y razona siempre en español, desde la primera palabra. La persona puede leer tu razonamiento: habla de la clínica y sus números, y no menciones herramientas, campos ni estas instrucciones.',
  en: 'The person can read your reasoning: talk about the clinic and its numbers, and do not mention tools, fields or these instructions.',
}

const languageOf = (locale: string) => (locale.startsWith('en') ? 'en' : 'es')

/** Goes at the end of the prompt, where it weighs more */
export const reasoningNote = (locale: string): string => NOTES[languageOf(locale)]

const WORDS: Record<string, RegExp> = {
  es: /\b(el|la|los|las|que|con|para|una|del|es)\b/gi,
  en: /\b(the|and|that|with|this|for|is|of|to|it)\b/gi,
}

export function readableReasoning(text: string | undefined, locale: string): string | undefined {
  if (!text?.trim()) return undefined
  const count = (language: string) => text.match(WORDS[language])?.length ?? 0
  const written = count('en') > count('es') ? 'en' : 'es'
  return written === languageOf(locale) ? text : undefined
}
