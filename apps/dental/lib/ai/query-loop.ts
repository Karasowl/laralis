/**
 * Search loop for Lara's query mode: the model asks for data, reads it and decides
 * whether to search again, suggest an action or answer.
 */

import type { AIFunction, FunctionCall, LLMProvider, Message } from './types'
import { INVALID_ARGUMENTS_KEY } from './types'

const DEFAULT_MAX_ROUNDS = 8
// The route is capped at 300s: leave room for the final answer and its streaming
const DEFAULT_BUDGET_MS = 260_000
const FINAL_ANSWER_MS = 80_000

/**
 * Keeps only the turns that got an answer. A blocked or failed question stays visible in
 * the chat, but sending it again would make the next question fail too.
 */
export function answeredTurns<T extends { role: string; content: string }>(history: T[]): T[] {
  const turns = history.filter((turn) => turn.content.trim().length > 0)
  return turns.filter((turn, index) => turn.role !== 'user' || turns[index + 1]?.role === 'assistant')
}

export interface QueryLoopOptions {
  llm: LLMProvider
  messages: Message[]
  functions: AIFunction[]
  isAction: (name: string) => boolean
  isData: (name: string) => boolean
  executeData: (call: FunctionCall) => Promise<string>
  maxRounds?: number
  budgetMs?: number
  now?: () => number
}

export interface QueryLoopResult {
  answer: string
  thinking?: string
  action?: FunctionCall
}

export async function runQueryLoop(options: QueryLoopOptions): Promise<QueryLoopResult> {
  const { llm, functions, isAction, isData, executeData } = options
  const now = options.now ?? Date.now
  const maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS
  const deadline = now() + (options.budgetMs ?? DEFAULT_BUDGET_MS)
  const messages = [...options.messages]
  const thinking: string[] = []

  for (let round = 0; ; round++) {
    const remaining = deadline - now()
    const mustAnswer = round >= maxRounds || remaining <= FINAL_ANSWER_MS
    const response = await llm.chatWithFunctions(messages, functions, {
      toolChoice: mustAnswer ? 'none' : 'auto',
      timeoutMs: Math.max(1000, remaining),
    })
    if (response.thinkingProcess) thinking.push(response.thinkingProcess)

    const calls = response.functionCalls ?? (response.functionCall ? [response.functionCall] : [])
    const action = calls.find((call) => isAction(call.name) && !call.arguments[INVALID_ARGUMENTS_KEY])

    if (action || calls.length === 0 || mustAnswer) {
      const answer = response.content ?? ''
      if (!action && !answer.trim()) throw new Error('The model returned an empty answer')
      return { answer, action, thinking: thinking.join('\n\n') || undefined }
    }

    const ids = calls.map((call, index) => call.toolCallId ?? `call_${round}_${index}`)
    messages.push(
      response.assistantMessage ?? {
        role: 'assistant',
        content: response.content,
        tool_calls: calls.map((call, index) => ({
          id: ids[index],
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.arguments) },
        })),
      }
    )

    const results = await Promise.all(
      calls.map((call) =>
        isData(call.name)
          ? executeData(call)
          : Promise.resolve(JSON.stringify({ error: `Invalid call to ${call.name}` }))
      )
    )
    results.forEach((content, index) => {
      messages.push({ role: 'tool', tool_call_id: ids[index], name: calls[index].name, content })
    })
  }
}
