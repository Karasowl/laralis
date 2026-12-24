// @vitest-environment node
import { cloneElement } from 'react'
import { renderToBuffer } from '@react-pdf/renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PrescriptionPDF, type PrintablePrescription } from './prescription-pdf'
import { readPages } from './read-pages'

type Block = { props: { fixed?: boolean }; box: { top: number; height: number } }
type Rendered = { _INTERNAL__LAYOUT__DATA_: { children: Array<{ children: Block[] }> } }

const PAGE_END = 792 - 40

// Drawing a file takes its time when the computer is busy
vi.setConfig({ testTimeout: 30_000 })

/** Every block of a page, from top to bottom, has to end before the next one starts */
function expectNothingCovered(blocks: Block[]) {
  let end = 0
  for (const { box } of blocks.filter((block) => !block.props.fixed)) {
    expect(box.top).toBeGreaterThanOrEqual(end - 0.01)
    end = box.top + box.height
  }
  expect(end).toBeLessThanOrEqual(PAGE_END + 0.01)
}

/** The text of each page of the file */
async function print(
  prescription: PrintablePrescription,
  contact: { clinicAddress?: string | null; clinicPhone?: string | null } = {}
): Promise<string[]> {
  const onRender = (result: object) => {
    for (const page of (result as Rendered)._INTERNAL__LAYOUT__DATA_.children) expectNothingCovered(page.children)
  }
  const document = PrescriptionPDF({ prescription, clinicName: 'Clínica Ñandú', ...contact })
  return readPages(await renderToBuffer(cloneElement(document, { onRender })))
}

const medicines = (count: number, instructions = 'Tomar con alimentos') =>
  Array.from({ length: count }, (_, index) => ({
    medication_name: `Medicina-${index + 1}`,
    medication_strength: '400 mg',
    medication_form: 'Tableta',
    dosage: `Dosis-${index + 1}`,
    frequency: 'Cada 8 horas',
    duration: '3 días',
    quantity: '9 tabletas',
    instructions,
  }))

const prescription = (extra: PrintablePrescription = {}): PrintablePrescription => ({
  prescription_number: '2026-00001',
  prescription_date: '2026-12-23',
  status: 'active',
  prescriber_name: 'Dra. Prueba',
  prescriber_license: '7654321',
  valid_until: '2027-01-22',
  diagnosis: 'Dolor posterior a la extracción',
  pharmacy_notes: 'No sustituir',
  patient: { first_name: 'Ana', last_name: 'Sol', birth_date: '1990-12-24', address: 'Calle 1', phone: '55 0000 0000' },
  items: medicines(1),
  ...extra,
})

const timeZone = process.env.TZ
afterEach(() => {
  if (timeZone === undefined) delete process.env.TZ
  else process.env.TZ = timeZone
})

describe('the PDF of a prescription', () => {
  it('says everything in one page when it fits', async () => {
    const pages = await print(prescription({ notes: 'Dieta blanda por 3 días' }))
    expect(pages).toHaveLength(1)
    for (const text of [
      'Clínica Ñandú', 'RECETA MÉDICA', 'No. 2026-00001', 'Ana Sol', 'Calle 1', '55 0000 0000',
      'Dolor posterior a la extracción', '1. Medicina-1 400 mg - Tableta', 'Cada 8 horas', 'Tomar con alimentos',
      'INDICACIONES ADICIONALESDieta blanda por 3 días', 'NOTAS PARA LA FARMACIANo sustituir',
      'Dra. Prueba', 'Cédula Prof.: 7654321',
    ]) expect(pages[0]).toContain(text)
    expect(pages[0]).not.toMatch(/CANCELADA|Página/)
  })

  it('fits three medicines, the signature and where the clinic is in one page', async () => {
    const pages = await print(
      prescription({ items: medicines(3), prescriber_specialty: 'Endodoncia', pharmacy_notes: null }),
      { clinicAddress: 'Av. Uno 23, Toluca', clinicPhone: '722 000 0000' }
    )
    expect(pages).toHaveLength(1)
    expect(pages[0]).toContain('Clínica ÑandúAv. Uno 23, Toluca  |  Tel: 722 000 0000RECETA MÉDICA')
  })

  it('does not mention what is empty', async () => {
    const pages = await print({
      prescription_date: '2026-12-23', prescriber_name: 'Dra. Prueba', diagnosis: ' ', valid_until: null, notes: ' ', pharmacy_notes: '',
      patient: { first_name: 'Ana', last_name: null, birth_date: null, phone: '' },
      items: [{ medication_name: 'Ibuprofeno', dosage: '1 tableta', frequency: 'Cada 8 horas', duration: null, quantity: '', instructions: ' ' }],
    }, { clinicAddress: null, clinicPhone: ' ' })
    expect(pages).toEqual([[
      'Clínica Ñandú', 'RECETA MÉDICA', 'Fecha: 23 de diciembre de 2026', 'DATOS DEL PACIENTE', 'Nombre', 'Ana',
      'MEDICAMENTOS', '1. Ibuprofeno', 'Dosis', '1 tableta', 'Frecuencia', 'Cada 8 horas', 'Dra. Prueba',
    ].join('')])
    expect((await print(prescription({ patient: null })))[0]).not.toMatch(/PACIENTE|Nombre|undefined|null/)
  })

  it('prints accents and signs, and says in words the ones the font does not have', async () => {
    const [page] = await print(prescription({
      patient: { first_name: 'Íñigo', last_name: 'Ünal Çelik' },
      items: medicines(1, '¿Dudas? ¡Llame! 1ª y 2º, ½ tableta si la fiebre es ≥ 38 °C'),
    }))
    expect(page).toContain('Íñigo Ünal Çelik')
    expect(page).toContain('¿Dudas? ¡Llame! 1ª y 2º, ½ tableta si la fiebre es mayor o igual a 38 °C')
  })

  it('writes the same days and age whatever the time zone of the server', async () => {
    for (const zone of ['UTC', 'America/Mexico_City', 'Pacific/Auckland']) {
      process.env.TZ = zone
      const [page] = await print(prescription())
      expect(page, zone).toContain('Fecha: 23 de diciembre de 2026')
      expect(page, zone).toContain('Esta receta es válida hasta el 22 de enero de 2027')
      expect(page, zone).toContain('Edad35 años')
    }
    expect((await print(prescription({ prescription_date: '2020-01-10' })))[0]).toContain('Edad29 años')
  })

  it('is marked on every page when it was cancelled', async () => {
    const pages = await print(prescription({ status: 'cancelled', items: medicines(8) }))
    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages) expect(page).toContain('CANCELADA')
  })
})

describe('a long prescription', () => {
  it('goes on in more pages with every medicine whole and the signature at the end', async () => {
    for (const count of [2, 3, 4, 5, 6, 9, 14]) {
      const pages = await print(prescription({ items: medicines(count) }))
      for (let position = 1; position <= count; position += 1) {
        const whole = `${position}. Medicina-${position} 400 mg - TabletaDosisDosis-${position}FrecuenciaCada 8 horas` +
          'Duración3 díasCantidad9 tabletasIndicacionesTomar con alimentos'
        expect(pages.filter((page) => page.includes(whole)), `${position} of ${count}`).toHaveLength(1)
      }
      const last = pages[pages.length - 1]
      expect(pages.filter((page) => page.includes('Dra. Prueba'))).toEqual([last])
      expect(last).toContain(`Medicina-${count} `)
      expect(pages[0]).toContain('Medicina-1 ')
      if (pages.length > 1) {
        pages.forEach((page, index) =>
          expect(page).toContain(`Receta No. 2026-00001  |  Ana Sol  |  Página ${index + 1} de ${pages.length}`))
      }
      if (count === 14) expect(pages).toHaveLength(3)
    }
  })

  it('never leaves a page with only the name of the patient or only the signature', async () => {
    const long = Array(15).fill('Suspender si aparecen ronchas').join('\n')
    const single = prescription({ items: medicines(1, long), diagnosis: null, pharmacy_notes: null })

    const withNotes = await print({ ...single, pharmacy_notes: long })
    expect(withNotes).toHaveLength(2)
    expect(withNotes[0]).toContain('Medicina-1')
    expect(withNotes[1]).toMatch(/^NOTAS PARA LA FARMACIA.*Dra\. Prueba/)

    const withBoth = await print({ ...single, notes: long, pharmacy_notes: 'No sustituir' })
    expect(withBoth).toHaveLength(2)
    expect(withBoth[0]).toContain('Medicina-1')
    expect(withBoth[1]).toMatch(/^NOTAS PARA LA FARMACIANo sustituirDra\. Prueba/)

    const withDiagnosis = await print({ ...single, diagnosis: long })
    expect(withDiagnosis).toHaveLength(2)
    expect(withDiagnosis[0]).toContain('DIAGNÓSTICO')
    expect(withDiagnosis[1]).toMatch(/^MEDICAMENTOS1\. Medicina-1.*Dra\. Prueba/)
  })

  it('does not lose a word of very long texts', async () => {
    const paragraph = Array.from({ length: 700 }, (_, index) => `palabra${index}`).join(' ')
    const list = Array.from({ length: 70 }, (_, index) => `renglón ${index}`).join('\n')
    const items = medicines(5)
    items[1].instructions = paragraph
    items[4].instructions = list
    const text = (await print(prescription({ items, diagnosis: paragraph, notes: paragraph, pharmacy_notes: list }))).join('')
    expect(text.match(/palabra\d+/g)).toHaveLength(2100)
    expect(text.match(/renglón \d+/g)).toHaveLength(140)
  })
})
