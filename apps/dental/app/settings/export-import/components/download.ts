/** Puts something in a JSON file named after it and today's date, and returns its size in bytes. */
export function downloadJson(content: unknown, prefix: string, name: string): number {
  const today = new Date()
  const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((part) => String(part).padStart(2, '0'))
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  const file = new Blob([JSON.stringify(content)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = [prefix, slug, ...date].filter(Boolean).join('-') + '.json'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(link.href)
  return file.size
}
