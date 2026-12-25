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
import { INVALID_ARGUMENTS_KEY, LLMRefusalError, LLMRequestError } from '../../types'
import { getAIConfig, PROVIDER_ENDPOINTS, DEFAULT_MODELS } from '../../config'

const REASONING_EFFORTS = ['minimal', 'low', 'medium', 'high'] as const
type ReasoningEffort = (typeof REASONING_EFFORTS)[number]

export function resolveReasoningEffort(value: string | undefined): ReasoningEffort {
  return REASONING_EFFORTS.includes(value as ReasoningEffort)
    ? (value as ReasoningEffort)
    : 'high'
}

/**
 * Marks the system prompt (and the tools before it) as cacheable. Lara sends the same
 * long prompt on every search of a question, and Anthropic only caches it on request.
 */
function withPromptCache(message: Message) {
  if (message.role !== 'system' || !message.content) return message
  return {
    ...message,
    content: [{ type: 'text', text: message.content, cache_control: { type: 'ephemeral' } }],
  }
}

type ToolCall = NonNullable<Message['tool_calls']>[number]

function parseArguments(raw: string | undefined): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch {
    // Reported to the model below
  }
  return { [INVALID_ARGUMENTS_KEY]: true }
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
    const model = config.llm.defaultModel || DEFAULT_MODELS.llm.openrouter
    return JSON.stringify({
      model,
      messages: model.startsWith('anthropic/') ? messages.map(withPromptCache) : messages,
      reasoning: { effort: resolveReasoningEffort(config.llm.reasoningEffort) },
      ...(options?.maxTokens ? { max_tokens: options.maxTokens } : {}),
      ...extra,
    })
  }

  /**
   * Fetch with retry for temporary errors (429, 502, 503).
   * Backoff: 2s -> 4s.
   */
  private async request(body: string, options: Pick<LLMOptions, 'timeoutMs' | 'signal'> = {}): Promise<Response> {
    const maxRetries = 3
    const config = getAIConfig()
    const signals = [options.signal, options.timeoutMs && AbortSignal.timeout(options.timeoutMs)].filter(
      (signal): signal is AbortSignal => Boolean(signal)
    )
    const signal = signals.length > 0 ? AbortSignal.any(signals) : undefined
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.llm.apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'Laralis',
        },
        body,
        signal,
      })

      if (response.ok) return response

      const retryable = [429, 502, 503].includes(response.status)
      if (!retryable || attempt === maxRetries) {
        const error = await response.json().catch(() => ({}))
        throw new LLMRequestError(
          response.status,
          `OpenRouter API error: ${response.status} - ${error.error?.message || 'Unknown error'}`
        )
      }

      await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, attempt)))
      signal?.throwIfAborted()
    }

    throw new LLMRequestError(503, 'OpenRouter API error: 503 - Max retries exceeded')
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
        this.buildBody(messages, options, { tools, tool_choice: options?.toolChoice ?? 'auto' }),
        options
      )
      const data = await response.json()
      const message = data.choices?.[0]?.message

      if (!message) {
        throw new Error('No message returned from OpenRouter')
      }
      if (data.choices[0].finish_reason === 'content_filter' || message.refusal) {
        throw new LLMRefusalError()
      }

      const result: LLMResponse = {
        content: message.content || '',
      }

      if (message.tool_calls && message.tool_calls.length > 0) {
        result.functionCalls = message.tool_calls.map((toolCall: ToolCall) => ({
          name: toolCall.function.name,
          arguments: parseArguments(toolCall.function.arguments),
          toolCallId: toolCall.id,
        }))
        result.functionCall = result.functionCalls?.[0]
        result.assistantMessage = {
          role: 'assistant',
          content: message.content ?? null,
          tool_calls: message.tool_calls,
          ...(message.reasoning_details ? { reasoning_details: message.reasoning_details } : {}),
        }
      }

      if (typeof message.reasoning === 'string' && message.reasoning.length > 0) {
        result.thinkingProcess = message.reasoning
      }

      return result
    } catch (error) {
      if (!(error instanceof LLMRefusalError) && !options?.signal?.aborted) {
        console.error('[OpenRouterLLM] Function calling error:', error)
      }
      throw error
    }
  }
}
