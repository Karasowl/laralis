import { describe, expect, it } from 'vitest'
import { firstLanguage } from './first-language'

describe('firstLanguage', () => {
  it('opens in Spanish for a phone in Spanish', () => {
    expect(firstLanguage('', ['es-MX', 'es', 'en-US'])).toBe('es')
    expect(firstLanguage('clinicId=1', ['es-419'])).toBe('es')
  })

  it('takes the first language of the person that the app speaks', () => {
    expect(firstLanguage('', ['fr-FR', 'es-ES', 'en'])).toBe('es')
    expect(firstLanguage('', ['en-US', 'es'])).toBe('en')
    expect(firstLanguage('', ['fr-FR'])).toBe('en')
  })

  it('respects the language that was already chosen', () => {
    expect(firstLanguage('locale=en; clinicId=1', ['es-MX'])).toBeNull()
    expect(firstLanguage('clinicId=1; locale=es', ['en-US'])).toBeNull()
  })
})
