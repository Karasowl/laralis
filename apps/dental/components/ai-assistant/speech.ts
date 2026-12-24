/**
 * Reads answers aloud, one at a time: starting another one stops the one before.
 *
 * The security policy of the app does not allow audio elements to play generated files. When the
 * browser refuses, the same audio goes through Web Audio, which that policy does not cover.
 */
import { speechParts, speechText, type SpokenMoney } from './speech-text'

export type SpeechState = 'idle' | 'loading' | 'playing' | 'failed'

const KEPT_PARTS = 12

/** What was already read is not requested, nor paid, again */
const kept = new Map<string, Promise<ArrayBuffer>>()
let output: AudioContext | null = null
let elementsRefused = false
let stopCurrent: (() => void) | null = null

function load(text: string, language: string): Promise<ArrayBuffer> {
  const key = `${language}:${text}`
  const known = kept.get(key)
  if (known) return known
  const audio = fetch('/api/ai/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language }),
  }).then((response) => {
    if (!response.ok) throw new Error(`The voice service answered ${response.status}`)
    return response.arrayBuffer()
  })
  kept.set(key, audio)
  audio.catch(() => kept.delete(key))
  if (kept.size > KEPT_PARTS) kept.delete(kept.keys().next().value as string)
  return audio
}

/** Resolves when it ends or is stopped. Rejects when the browser cannot play it this way */
type Playback = { done: Promise<void>; stop: () => void }

function playElement(data: ArrayBuffer): Playback {
  const url = URL.createObjectURL(new Blob([data], { type: 'audio/mpeg' }))
  const audio = new Audio(url)
  let finish = () => {}
  const done = new Promise<void>((resolve, reject) => {
    finish = resolve
    audio.onended = () => resolve()
    audio.onerror = () => reject(new Error('The browser refused the audio'))
    audio.play().catch(reject)
  }).finally(() => URL.revokeObjectURL(url))
  return {
    done,
    stop: () => {
      audio.pause()
      finish()
    },
  }
}

function playContext(context: AudioContext, data: ArrayBuffer): Playback {
  const source = context.createBufferSource()
  let stopped = false
  const done = context.decodeAudioData(data.slice(0)).then(
    (buffer) =>
      new Promise<void>((resolve) => {
        if (stopped) return resolve()
        source.buffer = buffer
        source.connect(context.destination)
        source.onended = () => resolve()
        source.start()
      })
  )
  return {
    done,
    stop: () => {
      stopped = true
      if (source.buffer) source.stop()
    },
  }
}

/** Starts reading. Returns how to stop it */
export function speak(
  markdown: string,
  { language, money }: { language: string; money?: SpokenMoney },
  onState: (state: SpeechState) => void
): () => void {
  stopCurrent?.()
  // Phones only allow sound that starts with a tap, so the output opens before the audio arrives
  output ??= new AudioContext()
  const context = output
  void context.resume()

  let playing: Playback | null = null
  let stopped = false
  const finish = (state: SpeechState) => {
    if (stopped) return
    stopped = true
    playing?.stop()
    if (stopCurrent === stop) stopCurrent = null
    onState(state)
  }
  const stop = () => finish('idle')
  stopCurrent = stop

  const play = async (data: ArrayBuffer) => {
    if (!elementsRefused) {
      try {
        playing = playElement(data)
        await playing.done
        return
      } catch {
        elementsRefused = true
      }
    }
    if (stopped) return
    playing = playContext(context, data)
    await playing.done
  }

  const read = async () => {
    const parts = speechParts(speechText(markdown, money))
    for (let index = 0; index < parts.length && !stopped; index++) {
      const audio = await load(parts[index], language)
      if (stopped) return
      // The next piece travels while this one sounds
      if (parts[index + 1]) load(parts[index + 1], language).catch(() => {})
      onState('playing')
      await play(audio)
    }
    finish('idle')
  }

  onState('loading')
  read().catch((error) => {
    if (!stopped) console.error('[Lara] Could not read the answer aloud:', error)
    finish('failed')
  })
  return stop
}
