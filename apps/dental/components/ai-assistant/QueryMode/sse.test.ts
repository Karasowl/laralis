import { describe, expect, it } from 'vitest'
import { readEvents } from './sse'

const bytes = new TextEncoder()

/** Delivers the body in pieces of the given size, as a slow network would */
function body(text: string, size: number, fail = false) {
  const data = bytes.encode(text)
  let offset = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= data.length) return fail ? controller.error(new TypeError('network error')) : controller.close()
      controller.enqueue(data.slice(offset, offset + size))
      offset += size
    },
  })
}

async function collect(stream: ReadableStream<Uint8Array>) {
  const events: string[] = []
  for await (const event of readEvents(stream)) events.push(event)
  return events
}

const answer = [{ type: 'content', data: 'Ganaste $1,500 en ortodoncia el año pasado 🦷' }, { type: 'metadata', data: { a: 1 } }]
const text = [...answer.map((event) => JSON.stringify(event)), '[DONE]'].map((event) => `data: ${event}\n\n`).join('')

describe('readEvents', () => {
  it.each([1, 2, 3, 7, 50, 10_000])('gets every event whole when the network cuts it every %i bytes', async (size) => {
    const events = await collect(body(text, size))
    expect(events.slice(0, 2).map((event) => JSON.parse(event))).toEqual(answer)
    expect(events[2]).toBe('[DONE]')
    expect(events).toHaveLength(3)
  })

  it('reads the last event even without a line break after it', async () => {
    expect(await collect(body('data: uno\n\ndata: dos', 4))).toEqual(['uno', 'dos'])
  })

  it('ignores comments and accepts Windows line breaks', async () => {
    expect(await collect(body(': ping\r\n\r\ndata: uno\r\n\r\n', 5))).toEqual(['uno'])
  })

  it('gives what arrived before the connection dropped, and then fails', async () => {
    const events: string[] = []
    await expect(
      (async () => {
        for await (const event of readEvents(body('data: uno\n\ndata: do', 6, true))) events.push(event)
      })()
    ).rejects.toThrow('network error')
    expect(events).toEqual(['uno'])
  })
})
