import { describe, expect, it } from 'vitest'
import { speechParts, speechText } from './speech-text'

describe('speechText', () => {
  it('reads the words and not the symbols', () => {
    expect(speechText('## Resumen\n\n**Ingresos:** $6,700.00\n\n- `Blanqueamiento`: ~~$3,000.00~~ $2,700.00\n- *Limpieza* lista')).toBe(
      'Resumen. Ingresos: $6,700.00. Blanqueamiento: $3,000.00 $2,700.00. Limpieza lista.'
    )
  })

  it('says pesos, because the voice reads the sign as dollars', () => {
    const pesos = { amount: (whole: string, cents?: string) => (cents ? `${whole} pesos con ${cents} centavos` : `${whole} pesos`), minus: 'menos' }
    expect(speechText('Recibiste **$8,700.00** y gastaste $6,100.50.', pesos)).toBe(
      'Recibiste 8,700 pesos y gastaste 6,100 pesos con 50 centavos.'
    )
    expect(speechText('Perdiste -$500 y $-20.00, no −$3.00.', pesos)).toBe('Perdiste menos 500 pesos y menos 20 pesos, no menos 3 pesos.')
    expect(speechText('| Resina | $2,500.00 |', pesos)).toBe('Resina, 2,500 pesos.')
    expect(speechText('Son $1,000', undefined)).toBe('Son $1,000.')
  })

  it('reads a table row by row', () => {
    expect(speechText('| Servicio | Ingreso |\n|---|---:|\n| Resina | $2,500.00 |')).toBe('Servicio, Ingreso. Resina, $2,500.00.')
  })

  it('leaves out addresses and code, and keeps underscores inside words', () => {
    expect(speechText('Mira [el detalle](https://example.com/a?b=1) o https://example.com.\n```\nx = 1\n```\nplan_a')).toBe(
      'Mira el detalle o. plan_a.'
    )
  })

  it('keeps the arrow of a change as a pause', () => {
    expect(speechText('- Precio: $1,500.00 → $1,650.00')).toBe('Precio: $1,500.00 , $1,650.00.')
  })
})

describe('speechParts', () => {
  it('leaves a short text whole', () => {
    expect(speechParts('Hola. Van bien.')).toEqual(['Hola. Van bien.'])
    expect(speechParts('  ')).toEqual([])
  })

  it('cuts at the end of a sentence, a comma or a word, and loses nothing', () => {
    expect(speechParts('Uno dos. Tres cuatro.', [13])).toEqual(['Uno dos.', 'Tres cuatro.'])
    expect(speechParts('uno, dos, tres', [10])).toEqual(['uno, dos,', 'tres'])
    expect(speechParts('unodostrescuatro', [5])).toEqual(['unodo', 'stres', 'cuatr', 'o'])
    const long = 'Este mes atendiste a 6 pacientes. '.repeat(40).trim()
    const parts = speechParts(long)
    expect(parts.every((part) => part.length <= 500)).toBe(true)
    expect(parts.join(' ')).toBe(long)
    // The voice is made about twice as fast as it sounds: a short start is heard sooner
    expect(parts[0].length).toBeLessThanOrEqual(100)
    expect(parts[1].length).toBeLessThanOrEqual(200)
  })
})
