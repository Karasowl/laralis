import { describe, expect, it } from 'vitest'
import { readFileName } from './pdf-file'

describe('readFileName', () => {
  it('reads the name the server gave to the file', () => {
    expect(readFileName('attachment; filename="receta-2026-00012.pdf"', 'other.pdf')).toBe('receta-2026-00012.pdf')
  })

  it('prefers the one that keeps the accents', () => {
    const header = `attachment; filename="receta-Begona.pdf"; filename*=UTF-8''receta-Bego%C3%B1a%20%C3%81vila.pdf`

    expect(readFileName(header, 'other.pdf')).toBe('receta-Begoña Ávila.pdf')
  })

  it('falls back instead of failing when the header is missing or broken', () => {
    expect(readFileName(null, '2026-00012.pdf')).toBe('2026-00012.pdf')
    expect(readFileName('attachment', '2026-00012.pdf')).toBe('2026-00012.pdf')
    expect(readFileName(`attachment; filename="receta.pdf"; filename*=UTF-8''%E0%A4%A`, '2026-00012.pdf')).toBe('receta.pdf')
  })
})
