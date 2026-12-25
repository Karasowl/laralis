/** The name in `Content-Disposition`. `filename*` wins because it is the one that keeps the accents */
export function readFileName(header: string | null, fallback: string): string {
  const encoded = header?.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1]
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim())
    } catch {
      // Badly encoded: the plain name is still there
    }
  }
  return header?.match(/filename\s*=\s*"([^"]+)"/i)?.[1] ?? fallback
}

export function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Some phones read the file after the click, so its address has to live a little longer
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
