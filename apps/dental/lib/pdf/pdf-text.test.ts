import { describe, expect, it } from 'vitest'
import { splitIntoPieces, splitLongWord, toPdfText } from './pdf-text'

describe('toPdfText', () => {
  it('leaves Spanish as it is', () => {
    const text = '¿Dudas? ¡Llame! Año, pingüino, Ünal, 1º, ½ tableta, 38 °C, 5 µg/kg, 10 × 2, “comillas” – guion … • €'
    expect(toPdfText(text)).toBe(text)
  })

  it.each([
    ['5 \u03bcg por kilo', '5 \u00b5g por kilo'],
    ['de 5\u20117 días', 'de 5-7 días'],
    ['\u22122 grados', '-2 grados'],
    ['Si pasa de ≥38 °C\no de ≤ 35 °C → acuda', 'Si pasa de mayor o igual a 38 °C\no de menor o igual a 35 °C -> acuda'],
    ['2⅓ tabletas o ⅔', '2 1/3 tabletas o 2/3'],
    ['10⁴ y 10⁻³', '10^4 y 10^-³'],
    ['H₂O, 5 ㎖, 38 ℃', 'H2O, 5 ml, 38 °C'],
    ['β-lactámicos', 'beta-lactámicos'],
    ['1\ufe0f\u20e32 tabletas al despertar', '1. 2 tabletas al despertar'],
    ['2\ufe0f\u20e3 1 tableta', '2. 1 tableta'],
    ['cada 1\ufe0f\u20e32\ufe0f\u20e3 horas por 🔟 días', 'cada 12 horas por 10 días'],
    ['1\ufe0f\u20e3 2\ufe0f\u20e3 y 3\ufe0f\u20e3-4\ufe0f\u20e3', '1 2 y 3-4'],
    ['①2 tabletas ❷1 tableta ⒊5 ml', '1. 2 tabletas 2. 1 tableta 3. 5 ml'],
    ['Días ①②③', 'Días 1 2 3'],
    ['1💊3 veces al día', '1 • 3 veces al día'],
    ['2💊.5 ml', '2 .5 ml'],
    ['1✖\ufe0f3, 2➕1, 5➖2', '1×3, 2+1, 5-2'],
    ['1➗2 tableta', '1÷2 tableta'],
  ])('does not let %s turn into another dose', (written, printed) => {
    expect(toPdfText(written)).toBe(printed)
  })

  it.each([
    // The same cross that was drawn. With a word in its place, the second one would say the opposite
    ['❌ Fumar', '× Fumar'],
    ['🛑 Suspender el ibuprofeno', '× Suspender el ibuprofeno'],
    ['✖\ufe0f Tomar aspirina', '× Tomar aspirina'],
    ['Lunes ➡\ufe0f viernes, 8 am ⏩ 8 pm', 'Lunes -> viernes, 8 am -> 8 pm'],
    ['Si ⬆\ufe0f el dolor o 🔻 la fiebre', 'Si ? el dolor o ? la fiebre'],
    ['\uf0b338 °C', '?38 °C'],
  ])('does not hide what %s means', (written, printed) => {
    expect(toPdfText(written)).toBe(printed)
  })

  it('keeps the letters of names from other languages', () => {
    expect(toPdfText('Ōta Łuczak Željko')).toBe('Ota Luczak Željko')
    expect(toPdfText('Jose\u0301 Nun\u0303ez')).toBe('José Nuñez')
  })

  it('takes out what is not seen and marks what cannot be printed', () => {
    expect(toPdfText('Con agua 😀\u200b\ufe0f')).toBe('Con agua')
    expect(toPdfText('Con agua😀, y reposo 😀.\n👩\u200d⚕\ufe0f Ana👋y Luis (😀 los dos)')).toBe('Con agua, y reposo.\nAna y Luis (los dos)')
    expect(toPdfText('⏰ Cada 12 horas ⌛')).toBe('Cada 12 horas')
    expect(toPdfText('1\ufe0f\u20e3 Con alimentos\n2\ufe0f\u20e3 Solo 3 días')).toBe('1 Con alimentos\n2 Solo 3 días')
    expect(toPdfText('Uno\tdos\u00a0tres\r\ncuatro')).toBe('Uno dos tres\ncuatro')
    expect(toPdfText('李 Ana')).toBe('? Ana')
  })

  it('starts each line of a list with the same sign, whatever it had where it was copied from', () => {
    for (const sign of '●■▪◦○□▫►▶▸◆◇‣⁃✓\uf0b7\uf0a7\uf0d8\uf0fc') expect(toPdfText(`${sign} Reposo`)).toBe('• Reposo')
    expect(toPdfText('Lunes ⇨ viernes, mañana ↔ noche')).toBe('Lunes -> viernes, mañana <-> noche')
    // These may mean more or less of something, so they are not hidden
    expect(toPdfText('▲ dosis')).toBe('? dosis')
  })

  it('is empty when there is nothing to say', () => {
    for (const nothing of [null, undefined, '', '  \n ']) expect(toPdfText(nothing)).toBe('')
    expect(toPdfText(5)).toBe('5')
  })
})

describe('splitLongWord', () => {
  it('only breaks what would not fit in a line', () => {
    expect(splitLongWord('Ibarrengoitia')).toEqual(['Ibarrengoitia'])
    const address = 'https://ejemplo.test/instrucciones/muy/largas/sin/espacios'
    expect(splitLongWord(address).length).toBeGreaterThan(1)
    expect(splitLongWord(address).join('')).toBe(address)
  })
})

describe('splitIntoPieces', () => {
  it('leaves a normal text in one piece', () => {
    expect(splitIntoPieces('')).toEqual([''])
    expect(splitIntoPieces('Tomar con alimentos.\n\nNo suspender.')).toEqual(['Tomar con alimentos.\n\nNo suspender.'])
  })

  it('breaks a long one without losing a word', () => {
    const paragraph = Array.from({ length: 900 }, (_, index) => `palabra${index}`).join(' ')
    const list = Array.from({ length: 70 }, (_, index) => `Día ${index}`).join('\n')
    for (const text of [paragraph, list, `Uno\n${paragraph}\n${list}`]) {
      const pieces = splitIntoPieces(text)
      expect(pieces.length).toBeGreaterThan(1)
      expect(pieces.join(' ').split(/\s+/)).toEqual(text.split(/\s+/))
      for (const piece of pieces) {
        expect(piece.split('\n').length).toBeLessThanOrEqual(15)
        expect(piece.length).toBeLessThanOrEqual(1200)
      }
    }
    expect(splitIntoPieces('x'.repeat(3000)).join('')).toHaveLength(3000)
  })
})
