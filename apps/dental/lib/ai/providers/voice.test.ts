import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DeepgramSTT } from './stt/deepgram'
import { DeepgramTTS } from './tts/deepgram'

const heard = (transcript: string) =>
  new Response(JSON.stringify({ results: { channels: [{ alternatives: [{ transcript }] }] } }), { status: 200 })

describe('voice of Lara', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sends the recording itself, which is the only format the service reads', async () => {
    fetchMock.mockResolvedValue(heard('hola Lara'))
    const audio = new Blob(['sound'], { type: 'audio/webm;codecs=opus' })

    expect(await new DeepgramSTT().transcribe(audio, { language: 'es' })).toBe('hola Lara')

    const [url, init] = fetchMock.mock.calls[0]
    expect(new URL(url).searchParams.get('language')).toBe('es')
    expect(init.body).toBe(audio)
    expect(init.headers['Content-Type']).toBe('audio/webm;codecs=opus')
  })

  it('returns an empty text when nobody spoke, because that is not a failure', async () => {
    fetchMock.mockResolvedValue(heard(''))
    expect(await new DeepgramSTT().transcribe(new Blob(['noise']), {})).toBe('')
  })

  it('reads in the language of the person with voices that exist', async () => {
    fetchMock.mockImplementation(async () => new Response(new ArrayBuffer(2), { status: 200 }))
    const model = (call: number) => new URL(fetchMock.mock.calls[call][0]).searchParams.get('model')
    const voice = new DeepgramTTS()

    await voice.synthesize('Hola')
    await voice.synthesize('Hola', { language: 'es' })
    await voice.synthesize('Hello', { language: 'en' })

    expect([model(0), model(1), model(2)]).toEqual(['aura-2-celeste-es', 'aura-2-celeste-es', 'aura-2-thalia-en'])
  })
})
