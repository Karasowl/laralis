'use client'

/** Records what the person says and turns it into text */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Loader2, Mic, Square } from 'lucide-react'
import { cn } from '@/lib/utils'

interface VoiceRecorderProps {
  onTranscript: (text: string) => void
  /** Gets the message to show, or null when the person tries again */
  onError: (message: string | null) => void
  disabled?: boolean
  /** Small, for the same line where the person writes */
  compact?: boolean
}

type State = 'idle' | 'starting' | 'recording' | 'transcribing'

/** A forgotten recording ends by itself */
const MAX_RECORDING_MS = 120_000
/** Less than this is a tap by mistake */
const MIN_RECORDING_MS = 400

const EXTENSIONS: Array<[format: string, extension: string]> = [
  ['mp4', 'm4a'],
  ['ogg', 'ogg'],
  ['webm', 'webm'],
]

const MICROPHONE_ERRORS: Record<string, string> = {
  NotAllowedError: 'microphonePermission',
  SecurityError: 'microphonePermission',
  NotFoundError: 'noMicrophone',
  NotReadableError: 'microphoneBusy',
  AbortError: 'microphoneBusy',
}

async function transcribe(audio: Blob, language: string, signal: AbortSignal): Promise<string> {
  const extension = EXTENSIONS.find(([format]) => audio.type.includes(format))?.[1] ?? 'webm'
  const form = new FormData()
  form.append('audio', audio, `recording.${extension}`)
  form.append('language', language)
  const response = await fetch('/api/ai/transcribe', { method: 'POST', body: form, signal })
  if (!response.ok) throw new Error(`The transcription answered ${response.status}`)
  return String((await response.json()).transcript ?? '').trim()
}

export function VoiceRecorder({ onTranscript, onError, disabled = false, compact = false }: VoiceRecorderProps) {
  const t = useTranslations('aiAssistant.entry')
  const language = useLocale()
  const [state, setState] = useState<State>('idle')
  const recorder = useRef<MediaRecorder | null>(null)
  const session = useRef<AbortController | null>(null)
  const callbacks = useRef({ onTranscript, onError })
  callbacks.current = { onTranscript, onError }

  // Closing the window turns the microphone off and forgets what was recorded
  useEffect(
    () => () => {
      session.current?.abort()
    },
    []
  )

  const start = useCallback(async () => {
    if (session.current && !session.current.signal.aborted) return
    const controller = new AbortController()
    session.current = controller
    const { signal } = controller
    const end = (problem?: string) => {
      if (signal.aborted) return
      controller.abort()
      setState('idle')
      if (problem) callbacks.current.onError(t(`errors.${problem}`))
    }

    callbacks.current.onError(null)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return end('voiceUnsupported')

    setState('starting')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      console.error('[Lara] The microphone did not open:', error)
      return end(MICROPHONE_ERRORS[(error as Error).name] ?? 'noMicrophone')
    }
    const release = () => stream.getTracks().forEach((track) => track.stop())
    if (signal.aborted) return release()

    try {
      const active = new MediaRecorder(stream)
      const chunks: Blob[] = []
      const startedAt = Date.now()
      const limit = setTimeout(() => active.state === 'recording' && active.stop(), MAX_RECORDING_MS)
      signal.addEventListener('abort', () => {
        clearTimeout(limit)
        if (active.state !== 'inactive') active.stop()
        release()
      })
      active.ondataavailable = ({ data }) => data.size > 0 && chunks.push(data)
      active.onstop = async () => {
        clearTimeout(limit)
        release()
        if (signal.aborted) return
        if (chunks.length === 0 || Date.now() - startedAt < MIN_RECORDING_MS) return end('noAudioRecorded')
        setState('transcribing')
        try {
          const text = await transcribe(new Blob(chunks, { type: active.mimeType || 'audio/webm' }), language, signal)
          if (signal.aborted) return
          end(text ? undefined : 'noSpeech')
          if (text) callbacks.current.onTranscript(text)
        } catch (error) {
          if (signal.aborted) return
          console.error('[Lara] Could not transcribe:', error)
          end('transcriptionFailed')
        }
      }
      active.start()
      recorder.current = active
      setState('recording')
    } catch (error) {
      console.error('[Lara] Could not record:', error)
      release()
      end('voiceUnsupported')
    }
  }, [language, t])

  const recording = state === 'recording'
  const working = state === 'starting' || state === 'transcribing'
  const icon = compact ? 'h-5 w-5' : 'h-6 w-6'

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={() => (recording ? recorder.current?.stop() : void start())}
        disabled={working || (disabled && !recording)}
        className={cn(
          'relative flex shrink-0 items-center justify-center shadow-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
          compact ? 'h-11 w-11 rounded-lg' : 'h-16 w-16 rounded-full',
          recording ? 'animate-pulse bg-destructive hover:bg-destructive/90' : 'bg-primary hover:bg-primary/90',
          !compact && !recording && 'hover:scale-110'
        )}
        aria-label={recording ? t('stopRecording') : t('speak')}
      >
        {recording ? (
          <Square className={cn(icon, 'text-destructive-foreground')} />
        ) : working ? (
          <Loader2 className={cn(icon, 'animate-spin text-primary-foreground')} />
        ) : (
          <Mic className={cn(icon, 'text-primary-foreground')} />
        )}
        {recording && !compact && (
          <span className="absolute inset-0 animate-ping rounded-full border-4 border-destructive/30" />
        )}
      </button>

      <p role="status" className={cn('text-sm font-medium text-muted-foreground', compact && 'sr-only')}>
        {recording ? t('recording') : state === 'transcribing' ? t('transcribing') : t('tapToSpeak')}
      </p>
    </div>
  )
}
