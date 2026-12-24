/**
 * AI service: the single entry point to the language and voice providers.
 *
 * Providers are created on first use, because the build runs without their keys.
 */
import { userHasPermission } from '@/lib/permissions'
import { allowedActions } from './actions-functions'
import { ActionError } from './actions/plan'
import { prepareAction, type ActionContext } from './actions/run'
import { ClinicDataLoader, DATA_FUNCTIONS, buildDataToolsPrompt, executeDataFunction, isDataFunction } from './data-tools'
import { clinicToday } from './data-tools/values'
import { AIProviderFactory } from './factory'
import { buildEntrySystemPrompt } from './prompts/entry-prompt'
import { buildOverviewPrompt } from './prompts/overview-prompt'
import { buildAnalyticsSystemPrompt } from './prompts/query-prompt'
import { answeredTurns, runQueryLoop } from './query-loop'
import { buildOverview } from './snapshot/overview'
import type {
  ActionSuggestion,
  ActionType,
  EntryContext,
  FunctionCall,
  LLMProvider,
  Message,
  QueryContext,
  QueryResult,
  STTProvider,
  TTSProvider,
} from './types'

export class AIService {
  private stt: STTProvider | null = null
  private llm: LLMProvider | null = null
  private tts: TTSProvider | null = null

  private getSTT(): STTProvider {
    this.stt ??= AIProviderFactory.createSTT()
    return this.stt
  }

  private getLLM(): LLMProvider {
    this.llm ??= AIProviderFactory.createLLM()
    return this.llm
  }

  private getTTS(): TTSProvider {
    this.tts ??= AIProviderFactory.createTTS()
    return this.tts
  }

  async transcribe(audio: Blob, language?: string): Promise<string> {
    return this.getSTT().transcribe(audio, { language })
  }

  async chat(messages: Message[]): Promise<string> {
    return this.getLLM().chat(messages)
  }

  /** Reads the value of one form field from what the person said */
  async chatForEntry(userInput: string, context: EntryContext): Promise<string> {
    return this.chat([
      { role: 'system', content: buildEntrySystemPrompt(context) },
      { role: 'user', content: userInput },
    ])
  }

  /**
   * Answers a question about the clinic, or proposes one change for the person to confirm.
   * Reads, numbers and actions are limited to what that person may see and do.
   */
  async queryDatabase(
    question: string,
    context: QueryContext,
    actionContext: (loader: ClinicDataLoader) => Promise<ActionContext>
  ): Promise<QueryResult> {
    const { clinicId, userId, supabase, locale, conversationHistory = [], signal } = context
    const loader = new ClinicDataLoader({
      clinicId,
      supabase,
      can: (permission) => userHasPermission(userId, clinicId, permission),
    })
    const today = clinicToday()
    const [overview, actions] = await Promise.all([buildOverview(loader, today), allowedActions(loader)])
    const names = actions.map((action) => action.name)
    const system = [
      buildAnalyticsSystemPrompt({ locale, actions: names }),
      buildDataToolsPrompt(today),
      buildOverviewPrompt(overview),
    ].join('\n')

    const { answer, thinking, action } = await runQueryLoop({
      llm: this.getLLM(),
      messages: [{ role: 'system', content: system }, ...answeredTurns(conversationHistory), { role: 'user', content: question }],
      functions: [...actions, ...DATA_FUNCTIONS],
      isAction: (name) => names.includes(name),
      isData: isDataFunction,
      executeData: (call) => executeDataFunction(call.name, call.arguments, loader),
      prepareAction: async (call) => suggest(call, await actionContext(loader)),
      signal,
    })
    return { answer, thinking, suggestedAction: action }
  }

  async speakText(text: string, voice?: string): Promise<ArrayBuffer> {
    return this.getTTS().synthesize(text, { voice })
  }

  /** Which providers are active */
  getProviderInfo() {
    return {
      stt: this.getSTT().name,
      llm: this.getLLM().name,
      tts: this.getTTS().name,
    }
  }
}

/** The card of one action, worked out from the current data. The reason goes back to the model when it cannot be done */
export async function suggest(call: FunctionCall, context: ActionContext): Promise<ActionSuggestion | { error: string }> {
  const action = call.name as ActionType
  try {
    const { params, preview } = await prepareAction(action, call.arguments, context)
    return { id: crypto.randomUUID(), action, params, preview }
  } catch (error) {
    if (error instanceof ActionError) return { error: error.message }
    throw error
  }
}

export const aiService = new AIService()
