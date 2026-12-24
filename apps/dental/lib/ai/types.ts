/**
 * AI Provider Types
 *
 * Interfaces for interchangeable AI providers (STT, LLM, TTS).
 * Follows Strategy Pattern to allow switching providers without code changes.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import type { ActionPreview } from './actions/changes'

// ============================================================================
// Common Types
// ============================================================================

export interface Message {
  role: 'system' | 'user' | 'assistant' | 'function' | 'tool'
  content: string | null
  name?: string // For function responses (deprecated) and tool responses (required for tool role)
  function_call?: {
    // Deprecated - use tool_calls instead
    name: string
    arguments: string
  }
  tool_call_id?: string // Required for tool role - ID from the original tool call
  /** Provider reasoning blocks. Must be sent back untouched with tool results */
  reasoning_details?: unknown
  tool_calls?: Array<{
    // New format for function calling (assistant response)
    id: string
    type: 'function'
    function: {
      name: string
      arguments: string
    }
  }>
}

export interface Voice {
  id: string
  name: string
  language: string
  gender?: 'male' | 'female' | 'neutral'
}

// ============================================================================
// STT (Speech-to-Text) Provider Interface
// ============================================================================

export interface STTOptions {
  language?: string
  model?: string
  streaming?: boolean
}

export interface STTProvider {
  readonly name: string
  readonly supportsStreaming: boolean

  /**
   * Transcribe audio blob to text
   */
  transcribe(audio: Blob, options?: STTOptions): Promise<string>
}

// ============================================================================
// LLM (Large Language Model) Provider Interface
// ============================================================================

export interface LLMOptions {
  temperature?: number
  maxTokens?: number
  topP?: number
  stream?: boolean
  /** 'none' keeps the tools declared but forces a text answer */
  toolChoice?: 'auto' | 'none'
  /** Abort the request after this time */
  timeoutMs?: number
  /** The person stopped the question or closed the connection */
  signal?: AbortSignal
}

export interface AIFunction {
  name: string
  description: string
  parameters: {
    type: 'object'
    properties: Record<string, unknown>
    required?: string[]
  }
}

/** Argument key set when the model sent malformed JSON, so the call is rejected */
export const INVALID_ARGUMENTS_KEY = '__invalid_arguments'

/** The provider blocked the request under its usage policy */
export class LLMRefusalError extends Error {
  constructor(message = 'The provider blocked this request') {
    super(message)
    this.name = 'LLMRefusalError'
  }
}

/** The provider answered with an HTTP error. The status tells a busy service from a broken one */
export class LLMRequestError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
    this.name = 'LLMRequestError'
  }
}

export interface FunctionCall {
  name: string
  arguments: Record<string, unknown>
  toolCallId?: string // For new tool-based API (Kimi, etc)
}

export interface LLMResponse {
  content: string | null
  functionCall?: FunctionCall
  /** Every call of the turn, for providers that can ask for several at once */
  functionCalls?: FunctionCall[]
  /** Assistant message to append before the tool results */
  assistantMessage?: Message
  thinkingProcess?: string // Only for models with thinking capability (e.g., Kimi K2)
}

export interface LLMProvider {
  readonly name: string
  readonly supportsThinking: boolean
  readonly supportsFunctionCalling: boolean

  /**
   * Simple chat completion
   */
  chat(messages: Message[], options?: LLMOptions): Promise<string>

  /**
   * Chat with function calling support
   */
  chatWithFunctions(
    messages: Message[],
    functions: AIFunction[],
    options?: LLMOptions
  ): Promise<LLMResponse>
}

// ============================================================================
// TTS (Text-to-Speech) Provider Interface
// ============================================================================

export interface TTSOptions {
  voice?: string
  speed?: number
  format?: 'mp3' | 'wav' | 'opus'
  language?: string
}

export interface VoiceInfo {
  id: string
  name: string
  language: string
  gender?: 'male' | 'female' | 'neutral'
  description?: string
}

export interface TTSProvider {
  readonly name: string
  readonly supportsStreaming?: boolean

  /**
   * Convert text to speech audio
   */
  synthesize(text: string, options?: TTSOptions): Promise<ArrayBuffer>

  /**
   * Get available voices for this provider
   */
  getSupportedVoices(): Promise<VoiceInfo[]>
}

// ============================================================================
// AI Service Types (High-level API)
// ============================================================================

export interface EntryContext {
  entityType: string
  schema: Record<string, unknown>
  currentField?: string
  collectedData?: Record<string, unknown>
  locale: string
}

/**
 * Conversation context for multi-turn support
 * Enables Lara to remember entities, resolve pronouns, and maintain focus
 */
export interface ConversationContextData {
  /** Primary entity being discussed (e.g., a specific service) */
  primaryEntity?: {
    type: string
    name: string
    id?: string
  }
  /** Secondary entities mentioned recently */
  secondaryEntities?: Array<{
    type: string
    name: string
  }>
  /** Current time period context (e.g., "este mes") */
  timePeriod?: {
    label: string
    startDate?: string
    endDate?: string
  }
  /** Current topic/intent (e.g., "pricing", "profitability") */
  currentTopic?: string
  /** Pending suggested actions that haven't been executed */
  pendingActions?: string[]
  /** Summary of conversation so far */
  summary?: string
}

export interface QueryContext {
  clinicId: string
  userId: string
  locale: string
  supabase?: SupabaseClient
  conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>
  signal?: AbortSignal
}

export interface QueryResult {
  answer: string
  thinking?: string
  suggestedAction?: ActionSuggestion
}

// ============================================================================
// Actions
// ============================================================================

/** What Lara can do besides answering. The first five save changes, the rest only read */
export interface ActionParams {
  update_service_price: {
    service_id: string
    /** What the patient will pay */
    new_price_cents: number
    reason?: string
  }
  adjust_service_margin: {
    service_id: string
    /** Profit over the cost, the "margin" of the service form */
    target_margin_pct: number
  }
  bulk_update_prices: {
    change_type: 'percentage' | 'fixed'
    /** Percent, or cents when fixed */
    change_value: number
    /** All the services with a price when neither ids nor category are given */
    service_ids?: string[]
    category?: string
  }
  create_expense: {
    amount_cents: number
    category_id: string
    description: string
    /** YYYY-MM-DD */
    expense_date: string
  }
  update_time_settings: {
    /** Per month */
    work_days?: number
    hours_per_day?: number
    real_productivity_pct?: number
  }
  simulate_price_change: {
    service_id?: string
    change_type: 'percentage' | 'fixed'
    /** Percent, or cents when fixed */
    change_value: number
  }
  forecast_revenue: { days?: number }
  identify_underperforming_services: { min_margin_pct?: number }
  analyze_patient_retention: { period_days?: number }
  optimize_inventory: { days_ahead?: number }
  compare_periods: {
    /** YYYY-MM-DD, both ends included */
    period1_start: string
    period1_end: string
    period2_start: string
    period2_end: string
    metrics?: ('revenue' | 'expenses' | 'treatments' | 'patients')[]
  }
}

export type ActionType = keyof ActionParams

/** What Lara proposes and the person confirms on the card */
export interface ActionSuggestion {
  /** The same suggestion is never carried out twice */
  id: string
  action: ActionType
  params: ActionParams[ActionType]
  /** The changes the card shows, and the only ones that get saved */
  preview: ActionPreview
}
