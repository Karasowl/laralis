/** Quotes, line breaks and what some computers do not accept in the name of a file */
const NOT_ALLOWED = /[\u0000-\u001f\u007f"*/:<>?\\|\ud800-\udfff]+/g

const encodeMark = (mark: string) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`

/**
 * `Content-Disposition` for a download. A header only carries plain letters, so the name goes
 * twice: without accents in `filename` and complete in `filename*`, the one browsers prefer.
 */
export function attachmentHeader(fileName: string): string {
  const name = fileName.replace(NOT_ALLOWED, '-').normalize('NFC')
  const plain = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '_')
  const complete = encodeURIComponent(name).replace(/['()]/g, encodeMark)
  return `attachment; filename="${plain}"; filename*=UTF-8''${complete}`
}
