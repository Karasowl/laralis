import { describe, expect, it } from 'vitest'
import { attachmentHeader } from './attachment-header'

describe('attachmentHeader', () => {
  it('names the file', () => {
    expect(attachmentHeader('receta-2026-00001.pdf')).toBe(
      `attachment; filename="receta-2026-00001.pdf"; filename*=UTF-8''receta-2026-00001.pdf`
    )
  })

  it('gives the name with accents and without them', () => {
    expect(attachmentHeader('receta-Año Ü.pdf')).toBe(
      `attachment; filename="receta-Ano U.pdf"; filename*=UTF-8''receta-A%C3%B1o%20%C3%9C.pdf`
    )
  })

  it('leaves out what would break the header or the name of a file', () => {
    expect(attachmentHeader('receta 1/2 "A"\r\nX: y\ud83d.pdf')).toBe(
      `attachment; filename="receta 1-2 -A-X- y-.pdf"; filename*=UTF-8''receta%201-2%20-A-X-%20y-.pdf`
    )
    expect(attachmentHeader("receta-(O'Hara)-日.pdf")).toBe(
      `attachment; filename="receta-(O'Hara)-_.pdf"; filename*=UTF-8''receta-%28O%27Hara%29-%E6%97%A5.pdf`
    )
  })
})
