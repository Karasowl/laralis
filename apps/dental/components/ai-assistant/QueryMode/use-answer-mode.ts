'use client'

import { useCallback, useEffect, useState } from 'react'
import type { AnswerMode } from './chat-api'

const SETTING = 'ai_model_preference'
const URL = '/api/settings/user'

/** The way of answering the person chose, remembered in their settings */
export function useAnswerMode(): [AnswerMode, (mode: AnswerMode) => void] {
  const [mode, setMode] = useState<AnswerMode>('kimi-k2-thinking')

  useEffect(() => {
    let mounted = true
    fetch(`${URL}?key=${SETTING}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        const saved = data?.settings?.[SETTING]
        if (mounted && (saved === 'kimi-k2-thinking' || saved === 'moonshot-v1-32k')) setMode(saved)
      })
      .catch((error) => console.error('[Lara] Could not read the preference:', error))
    return () => {
      mounted = false
    }
  }, [])

  const choose = useCallback((next: AnswerMode) => {
    setMode(next)
    fetch(URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: SETTING, value: next }),
    }).catch((error) => console.error('[Lara] Could not save the preference:', error))
  }, [])

  return [mode, choose]
}
