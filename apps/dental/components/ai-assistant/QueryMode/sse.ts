/**
 * Reads the events of a streamed answer. The network can cut a line, or even a character, at any
 * point, so an incomplete line waits for the rest instead of being thrown away.
 */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      pending += done ? decoder.decode() : decoder.decode(value, { stream: true })
      const lines = pending.split('\n')
      pending = done ? '' : lines.pop() ?? ''
      for (const line of lines) {
        if (line.startsWith('data: ')) yield line.slice(6).replace(/\r$/, '')
      }
      if (done) return
    }
  } finally {
    reader.cancel().catch(() => {})
  }
}
