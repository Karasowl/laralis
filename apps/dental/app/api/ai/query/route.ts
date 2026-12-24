/**
 * POST /api/ai/query: one question to Lara.
 *
 * Answers with server-sent events. The stream opens before the model answers and sends a sign of
 * life while it thinks, so a slow answer does not lose the connection. It always ends with [DONE]:
 * without it, the browser knows that something is missing.
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { aiService, ConversationContextManager, type ConversationContextData, type QueryResult } from '@/lib/ai'
import { laraAccess } from '@/lib/ai/access'
import { actionContext, clinicLoader } from '@/lib/ai/actions/api'
import { hasAIConfig, validateAIConfig } from '@/lib/ai/config'
import { suggest } from '@/lib/ai/service'
import { LLMRefusalError, LLMRequestError } from '@/lib/ai/types'
import { createClient } from '@/lib/supabase/server'
import { readJson, validateSchema } from '@/lib/validation'

export const runtime = 'nodejs'
export const maxDuration = 300

const MAX_QUESTION_CHARS = 4000
const MAX_TURNS = 20
const SIGN_OF_LIFE_MS = 10_000

const queryRequestSchema = z.object({
  query: z.string().min(1).max(MAX_QUESTION_CHARS),
  clinicId: z.string().uuid().optional(),
  locale: z.string().min(1).optional(),
  conversationHistory: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        // Older action suggestions carry no text; empty turns are dropped in the service
        content: z.string(),
      })
    )
    .optional(),
  model: z.enum(['kimi-k2-thinking', 'moonshot-v1-32k']).optional(),
})

type Access = { clinicId: string; userId: string }
type Turn = { role: 'user' | 'assistant'; content: string }

function streamAnswer(clinicId: string, work: (signal: AbortSignal) => Promise<QueryResult & { data?: unknown }>) {
  const encoder = new TextEncoder()
  const stopped = new AbortController()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (text: string) => {
        if (!stopped.signal.aborted) controller.enqueue(encoder.encode(text))
      }
      const send = (type: string, data: unknown) => write(`data: ${JSON.stringify({ type, data })}\n\n`)
      const signs = setInterval(() => write(': still thinking\n\n'), SIGN_OF_LIFE_MS)
      try {
        const { answer, ...metadata } = await work(stopped.signal)
        send('content', answer)
        send('metadata', { ...metadata, clinicId })
      } catch (error) {
        if (!stopped.signal.aborted) console.error('[API /ai/query] Error:', error)
        send('error', { code: problemOf(error) })
      }
      clearInterval(signs)
      write('data: [DONE]\n\n')
      if (!stopped.signal.aborted) controller.close()
    },
    cancel() {
      stopped.abort()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}

/** What the person needs to know. The provider's own message stays in the server log */
function problemOf(error: unknown): string {
  if (error instanceof LLMRefusalError) return 'content_blocked'
  if (error instanceof LLMRequestError && [429, 502, 503].includes(error.status)) return 'overloaded'
  return 'unavailable'
}

/** Only the end-to-end tests read it: the model gets the messages themselves, which say more */
function conversationContextOf({ clinicId, query, history }: { clinicId: string; query: string; history: Turn[] }) {
  if (history.length === 0) return undefined
  const manager = new ConversationContextManager('query', clinicId)
  history.forEach(({ role, content }, index) => {
    if (role === 'user') manager.processUserMessage(content, index)
    else manager.processAssistantMessage(content, index)
  })
  manager.processUserMessage(query, history.length)

  const { focus, actions, summary } = manager.getContext()
  const { primaryEntity, secondaryEntities, timePeriod, currentTopic } = focus
  if (!primaryEntity && !timePeriod && !currentTopic) return undefined
  return {
    primaryEntity: primaryEntity && { type: primaryEntity.type, name: primaryEntity.name, id: primaryEntity.id },
    secondaryEntities: secondaryEntities.map(({ type, name }) => ({ type, name })),
    timePeriod: timePeriod && { label: timePeriod.label, startDate: timePeriod.startDate, endDate: timePeriod.endDate },
    currentTopic,
    pendingActions: actions.filter((action) => action.status === 'suggested').map((action) => action.type),
    summary,
  } satisfies ConversationContextData
}

const QA_STAGE_SUPABASE_REF = 'kafbqdliromcveojtdar'

/** Fixed answer for the end-to-end tests, with the real numbers of the clinic and a real card */
async function qaAnswer(access: Access, query: string, history: Turn[]) {
  const loader = clinicLoader(access)
  const [patients, treatments, campaigns, card] = await Promise.all([
    loader.rows('patients'),
    loader.rows('treatments'),
    loader.rows('marketing_campaigns'),
    actionContext(access, loader).then((context) =>
      suggest(
        { name: 'update_time_settings', arguments: { work_days: 25, hours_per_day: 7, real_productivity_pct: 82 } },
        context
      )
    ),
  ])
  const campaignNames = campaigns
    .filter((campaign) => !campaign.is_archived)
    .map((campaign) => String(campaign.name ?? ''))
    .filter(Boolean)
    .sort()
  const snapshot = {
    patientCount: patients.length,
    treatmentCount: treatments.length,
    campaignNames,
    hasMetaMayo: campaignNames.includes('Meta Mayo'),
  }
  return {
    answer:
      `Lara QA respondio de forma deterministica para: "${query}". ` +
      'La clinica mantiene contexto activo y puede proponer una accion verificable. ' +
      `Snapshot QA: patients=${snapshot.patientCount}; treatments=${snapshot.treatmentCount}; ` +
      `campaigns=${campaignNames.join(', ') || 'none'}; Meta Mayo=${snapshot.hasMetaMayo ? 'present' : 'absent'}.`,
    thinking: 'QA mock: no se llamo a ningun proveedor externo. Se genero una accion controlada para Cypress.',
    data: {
      source: 'qa-mock',
      checked: ['active_clinic', 'permissions', 'suggested_action', 'conversation_context'],
      clinicSnapshot: snapshot,
      conversationContext: conversationContextOf({ clinicId: access.clinicId, query, history }) ?? null,
    },
    suggestedAction: 'error' in card ? undefined : card,
  }
}

export async function POST(request: NextRequest) {
  try {
    const qaMode = request.headers.get('x-laralis-qa-ai')
    if (qaMode && !process.env.NEXT_PUBLIC_SUPABASE_URL?.includes(QA_STAGE_SUPABASE_REF)) {
      return NextResponse.json({ error: 'QA AI mode is only available on stage' }, { status: 403 })
    }

    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(queryRequestSchema, body.data)
    if ('error' in parsed) return parsed.error
    const { query, locale = 'es', conversationHistory = [] } = parsed.data

    const access = await laraAccess(parsed.data.clinicId, ['lara.use_query_mode'])
    if (access.denied) return access.denied

    const history = conversationHistory.slice(-MAX_TURNS)
    if (qaMode === 'fail') {
      return NextResponse.json(
        { error: 'qa_ai_failure', message: 'QA forced Lara query failure', retryable: true },
        { status: 503 }
      )
    }
    if (qaMode === 'mock') return streamAnswer(access.clinicId, () => qaAnswer(access, query, history))

    if (!hasAIConfig()) return NextResponse.json({ error: 'AI service is not configured' }, { status: 503 })
    validateAIConfig()

    // Read before the stream opens: cookies are not available after the response starts
    const supabase = createClient()
    const texts = actionContext(access)
    return streamAnswer(access.clinicId, (signal) =>
      aiService.queryDatabase(
        query,
        { ...access, supabase, locale, conversationHistory: history, signal },
        async (loader) => ({ ...(await texts), loader })
      )
    )
  } catch (error) {
    console.error('[API /ai/query] Error:', error)
    return NextResponse.json({ error: 'unavailable' }, { status: 503 })
  }
}
