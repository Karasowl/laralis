import { inflateSync } from 'node:zlib'

/**
 * Only for tests: what can be read on each page of a PDF made with @react-pdf/renderer, one
 * text right after the other. Its letters are the ones of windows-1252, written in hexadecimal.
 */
export function readPages(pdf: Buffer): string[] {
  const source = pdf.toString('latin1')
  return Array.from(source.matchAll(/\/Type \/Page\n[^]*?\/Contents (\d+) 0 R/g), ([, id]) => {
    const start = source.indexOf('stream\n', source.indexOf(`\n${id} 0 obj\n`)) + 'stream\n'.length
    const content = inflateSync(pdf.subarray(start, source.indexOf('endstream', start))).toString('latin1')
    const texts = Array.from(content.matchAll(/\[([^\]]*)\] TJ/g), ([, letters]) => letters.replace(/<|>[^<]*/g, ''))
    return new TextDecoder('windows-1252').decode(Buffer.from(texts.join(''), 'hex'))
  })
}
