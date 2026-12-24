/** The first language of the browser that the app speaks. Null when one was already chosen. */
export function firstLanguage(cookies: string, preferred: readonly string[]): 'es' | 'en' | null {
  if (/(?:^|;\s*)locale=/.test(cookies)) return null
  const known = preferred.map((language) => language.slice(0, 2).toLowerCase()).find((code) => code === 'es' || code === 'en')
  return known === 'es' ? 'es' : 'en'
}

/** The languages of an Accept-Language header, the preferred one first. */
export function acceptedLanguages(header: string | null): string[] {
  return (header ?? '')
    .split(',')
    .map((part) => {
      const [language, ...params] = part.trim().split(';')
      const quality = params.map((param) => param.trim()).find((param) => param.startsWith('q='))
      return { language, quality: quality ? Number(quality.slice(2)) : 1 }
    })
    .filter(({ language, quality }) => language && quality > 0)
    .sort((a, b) => b.quality - a.quality)
    .map(({ language }) => language)
}
