/**
 * OpenRouter LLM Provider
 *
 * OpenAI-compatible gateway. Default model is anthropic/claude-fable-5.2 with
 * high reasoning effort, billed to the Anthropic BYOK keys configured in
 * OpenRouter (replaces Kimi K2 Thinking, retired by Moonshot).
 *
 * Reasoning models reject custom temperature/top_p, so those are not sent.
 */

import type {
  LLMProvider,
  LLMOptions,
  Message,
  AIFunction,
  LLMResponse,
} from '../../types'
import { getAIConfig, PROVIDER_ENDPOINTS, DEFAULT_MODELS } from '../../config'

const REASONING_EFFORTS = ['minimal', 'low', 'medium', 'high'] as const
type ReasoningEffort = (typeof REASONING_EFFORTS)[number]

export function resolveReasoningEffort(value: string | undefined): ReasoningEffort {
  return REASONING_EFFORTS.includes(value as ReasoningEffort)
    ? (value as ReasoningEffort)
    : 'high'
}

export class OpenRouterLLM implements LLMProvider {
  readonly name = 'openrouter'
  readonly supportsThinking = true
  readonly supportsFunctionCalling = true

  private get url(): string {
    return `${PROVIDER_ENDPOINTS.openrouter.base}${PROVIDER_ENDPOINTS.openrouter.chat}`
  }

  private buildBody(messages: Message[], options?: LLMOptions, extra?: Record<string, unknown>) {
    const config = getAIConfig()
    return JSON.stringify({
      model: config.llm.defaultModel || DEFAULT_MODELS.llm.openrouter,
      messages,
      reasoning: { effort: resolveReasoningEffort(config.llm.reasoningEffort) },
      ...(options?.maxTokens ? { max_tokens: options.maxTokens } : {}),
      ...extra,
    })
  }

  /**
   * Fetch with retry for temporary errors (429, 502, 503).
   * Backoff: 2s -> 4s.
   */
  private async request(body: string, maxRetries = 3): Promise<Response> {
    const config = getAIConfig()
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.llm.apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'Laralis',
        },
        body,
      })

      if (response.ok) return response

      const retryable = [429, 502, 503].includes(response.status)
      if (!retryable || attempt === maxRetries) {
        const error = await response.json().catch(() => ({}))
        throw new Error(
          `OpenRouter API error: ${response.status} - ${error.error?.message || 'Unknown error'}`
        )
      }

      await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, attempt)))
    }

    throw new Error('OpenRouter API error: 503 - Max retries exceeded')
  }

  async chat(messages: Message[], options?: LLMOptions): Promise<string> {
    try {
      const response = await this.request(this.buildBody(messages, options))
      const data = await response.json()
      return data.choices?.[0]?.message?.content || ''
    } catch (error) {
      console.error('[OpenRouterLLM] Chat error:', error)
      throw new Error(
        `Failed to get response from OpenRouter: ${error instanceof Error ? error.message : 'Unknown error'}`
      )
    }
  }

  /**
   * Streaming chat. Returns the raw SSE body from OpenRouter.
   */
  async chatStream(messages: Message[], options?: LLMOptions): Promise<ReadableStream> {
    const response = await this.request(this.buildBody(messages, options, { stream: true }))
    if (!response.body) {
      throw new Error('Response body is null')
    }
    return response.body
  }

  async chatWithFunctions(
    messages: Message[],
    functions: AIFunction[],
    options?: LLMOptions
  ): Promise<LLMResponse> {
    try {
      const tools = functions.map((fn) => ({
        type: 'function' as const,
        function: {
          name: fn.name,
          description: fn.description,
          parameters: fn.parameters,
        },
      }))

      const response = await this.request(
        this.buildBody(messages, options, { tools, tool_choice: 'auto' })
      )
      const data = await response.json()
      const message = data.choices?.[0]?.message

      if (!message) {
        throw new Error('No message returned from OpenRouter')
      }

      const result: LLMResponse = {
        content: message.content || '',
      }

      if (message.tool_calls && message.tool_calls.length > 0) {
        const toolCall = message.tool_calls[0]
        result.functionCall = {
          name: toolCall.function.name,
          arguments: JSON.parse(toolCall.function.arguments || '{}'),
          toolCallId: toolCall.id,
        }
      }

      if (typeof message.reasoning === 'string' && message.reasoning.length > 0) {
        result.thinkingProcess = message.reasoning
      }

      return result
    } catch (error) {
      console.error('[OpenRouterLLM] Function calling error:', error)
      throw new Error(
        `Failed to get response from OpenRouter with functions: ${error instanceof Error ? error.message : 'Unknown error'}`
      )
    }
  }
}
