'use client'

/** Button that reads one answer aloud */
import { useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { AlertCircle, Loader2, Volume2, VolumeX } from 'lucide-react'
import { speak, type SpeechState } from './speech'

export function AudioPlayer({ text, currency = 'MXN' }: { text: string; currency?: string }) {
  const t = useTranslations('aiAssistant.audio')
  const language = useLocale()
  const [state, setState] = useState<SpeechState>('idle')
  const stop = useRef<(() => void) | null>(null)

  // Closing Lara or opening another conversation silences it
  useEffect(() => () => stop.current?.(), [])

  // With another sign than pesos the voice already says it right
  const money =
    currency === 'USD'
      ? undefined
      : {
          amount: (whole: string, cents?: string) => (cents ? t('amountWithCents', { whole, cents }) : t('amount', { whole })),
          minus: t('minus'),
        }

  const active = state === 'loading' || state === 'playing'
  const label = state === 'loading' ? t('generating') : state === 'playing' ? t('stop') : t('listen')
  const Icon = state === 'loading' ? Loader2 : state === 'playing' ? VolumeX : Volume2

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (active) stop.current?.()
          else stop.current = speak(text, { language, money }, setState)
        }}
        className="-my-2 inline-flex min-h-11 items-center gap-1 rounded text-xs text-purple-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-purple-300"
        title={active ? t('stop') : t('listen')}
        data-testid="lara-audio-play"
      >
        <Icon className={state === 'loading' ? 'h-3 w-3 animate-spin' : 'h-3 w-3'} />
        <span>{label}</span>
      </button>
      {state === 'failed' && (
        <span role="alert" className="inline-flex items-center gap-1 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="h-3 w-3 shrink-0" />
          {t('error')}
        </span>
      )}
    </>
  )
}
