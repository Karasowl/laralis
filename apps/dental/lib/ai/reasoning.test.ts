import { describe, expect, it } from 'vitest'
import { readableReasoning } from './reasoning'

const SPANISH = 'Reviso si los pacientes nuevos de este mes coinciden con los atendidos: el resumen marca 6 y 6.'
const ENGLISH = "I'm checking whether raising Blanqueamiento to $2,900 could be read another way. The service has a promotion."

describe('readableReasoning', () => {
  it('shows it only in the language of the person', () => {
    expect(readableReasoning(SPANISH, 'es')).toBe(SPANISH)
    expect(readableReasoning(ENGLISH, 'es')).toBeUndefined()
    expect(readableReasoning(ENGLISH, 'en')).toBe(ENGLISH)
    expect(readableReasoning(SPANISH, 'en')).toBeUndefined()
  })

  it('has nothing to show without reasoning', () => {
    expect(readableReasoning(undefined, 'es')).toBeUndefined()
    expect(readableReasoning('  ', 'es')).toBeUndefined()
  })
})
