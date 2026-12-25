/**
 * Deepgram TTS Provider (Aura)
 *
 * Text-to-Speech using Deepgram's Aura model.
 * Ultra-low latency (<200ms TTFB) with enterprise-grade quality.
 *
 * Consolidates with Deepgram STT - uses same API key.
 */

import type { TTSProvider, TTSOptions, VoiceInfo } from '../../types'
import { DEFAULT_MODELS, getAIConfig, PROVIDER_ENDPOINTS } from '../../config'

/** Aura 2 voices. The names of the first version no longer exist and the service refuses them */
const VOICES: Record<string, VoiceInfo> = {
  'aura-2-celeste-es': { id: 'aura-2-celeste-es', name: 'Celeste', language: 'es', gender: 'female' },
  'aura-2-thalia-en': { id: 'aura-2-thalia-en', name: 'Thalia', language: 'en', gender: 'female' },
}

const defaultVoice = (language = 'es') =>
  Object.values(VOICES).find((voice) => voice.language === language)?.id ?? DEFAULT_MODELS.tts.deepgram

export class DeepgramTTS implements TTSProvider {
  readonly name = 'deepgram'
  readonly supportsStreaming = false // Aura doesn't support streaming yet

  /**
   * Synthesize text to speech using Deepgram Aura
   */
  async synthesize(text: string, options?: TTSOptions): Promise<ArrayBuffer> {
    const config = getAIConfig()
    const voice = options?.voice || defaultVoice(options?.language)
    const encoding = options?.format || 'mp3'

    // Build request URL with query params
    const params = new URLSearchParams({
      model: voice,
      encoding,
    })

    try {
      const response = await fetch(
        `${PROVIDER_ENDPOINTS.deepgram.base}${PROVIDER_ENDPOINTS.deepgram.tts}?${params}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Token ${config.tts.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text }),
        }
      )

      if (!response.ok) {
        throw new Error(`Deepgram TTS error: ${response.status} - ${await response.text()}`)
      }

      // Return audio buffer
      return response.arrayBuffer()
    } catch (error) {
      console.error('[DeepgramTTS] Synthesis error:', error)
      throw new Error(
        `Failed to synthesize speech with Deepgram: ${error instanceof Error ? error.message : 'Unknown error'}`
      )
    }
  }

  async getSupportedVoices(): Promise<VoiceInfo[]> {
    return Object.values(VOICES)
  }

  /**
   * Get specific voice info
   */
  getVoiceInfo(voiceId: string): VoiceInfo | undefined {
    return VOICES[voiceId]
  }
}
