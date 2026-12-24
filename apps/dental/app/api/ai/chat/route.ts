/**
 * POST /api/ai/chat
 *
 * mode "entry" reads one field of a form from what the person typed or said.
 * mode "simple" is a single question to the model, without data of the clinic.
 */
import { NextRequest, NextResponse } from 'next/server'
import { getLocale, getTranslations } from 'next-intl/server'
import { z } from 'zod'
import { aiService } from '@/lib/ai'
import { laraAccess } from '@/lib/ai/access'
import { clinicLoader } from '@/lib/ai/actions/api'
import { hasAIConfig } from '@/lib/ai/config'
import { getEntityPermission, getFieldOrder, hintOf, isEntityType } from '@/lib/ai/contexts/EntityContextBuilder'
import { clinicToday } from '@/lib/ai/data-tools/values'
import { readEntry } from '@/lib/ai/entry/read'
import { laraPermissionForMode } from '@/lib/ai/route-guards'
import { readJson, validateSchema } from '@/lib/validation'

export const runtime = 'nodejs'
export const maxDuration = 60

const MAX_INPUT_CHARS = 4000

const chatRequestSchema = z.object({
  userInput: z.string().trim().min(1).max(MAX_INPUT_CHARS),
  mode: z.enum(['entry', 'simple']).optional().default('simple'),
  clinicId: z.string().uuid().optional(),
  context: z.object({ entityType: z.string(), currentField: z.string().optional() }).passthrough().optional(),
})

const QA_STAGE_SUPABASE_REF = 'kafbqdliromcveojtdar'

/** Fixed reading for the end-to-end tests */
function qaValue(field: string | undefined, userInput: string): unknown {
  const value = userInput.trim()
  if (/^(skip|saltar|omitir)$/i.test(value)) return null
  const numeric = Number(value.replace(/[^\d.]/g, ''))
  if (field?.endsWith('_cents')) return Number.isFinite(numeric) ? Math.round(numeric * 100) : null
  const isNumber =
    field?.endsWith('_pesos') ||
    ['est_minutes', 'minutes', 'work_days', 'hours_per_day', 'real_pct', 'portions', 'depreciation_months'].includes(field ?? '')
  if (isNumber) return Number.isFinite(numeric) ? numeric : null
  if (field !== 'gender') return value
  const gender = value.toLowerCase()
  if (['male', 'masculino', 'hombre'].includes(gender)) return 'male'
  return ['female', 'femenino', 'mujer'].includes(gender) ? 'female' : 'other'
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(chatRequestSchema, body.data)
    if ('error' in parsed) return parsed.error
    const { userInput, context, mode, clinicId } = parsed.data

    const entity = context?.entityType
    const field = context?.currentField ?? ''
    const knownForm = isEntityType(entity) && getFieldOrder(entity).includes(field)
    const access = await laraAccess(clinicId, [
      laraPermissionForMode(mode === 'entry' ? 'entry' : 'query'),
      // Some fields answer with names of the clinic, so reading them needs the same as saving
      ...(mode === 'entry' && isEntityType(entity) ? [getEntityPermission(entity)] : []),
    ])
    if (access.denied) return access.denied

    const qaMode = request.headers.get('x-laralis-qa-ai')
    if (qaMode && !process.env.NEXT_PUBLIC_SUPABASE_URL?.includes(QA_STAGE_SUPABASE_REF)) {
      return NextResponse.json({ error: 'QA AI mode is only available on stage' }, { status: 403 })
    }
    if (qaMode === 'fail') {
      return NextResponse.json(
        { error: 'qa_entry_llm_failure', message: 'QA forced Lara entry mode failure', retryable: true },
        { status: 503 }
      )
    }
    if (qaMode === 'mock' && mode === 'entry') {
      return NextResponse.json({
        response: '',
        extracted_value: qaValue(context?.currentField, userInput),
        is_valid: true,
        validation_error: null,
        provider: 'qa-mock',
      })
    }

    if (mode === 'simple') {
      if (!hasAIConfig()) return NextResponse.json({ error: 'AI service is not configured' }, { status: 503 })
      return NextResponse.json({ response: await aiService.chat([{ role: 'user', content: userInput }]) })
    }

    if (!knownForm) {
      return NextResponse.json({ error: 'Unknown form or field' }, { status: 400 })
    }
    const [t, names, locale] = await Promise.all([
      getTranslations('aiAssistant.entry'),
      getTranslations('aiAssistant.entities'),
      getLocale(),
    ])
    const answer = await readEntry(entity, field, userInput, {
      loader: clinicLoader(access),
      today: clinicToday(),
      language: locale === 'es' ? 'Spanish' : 'English',
      record: names(entity),
      label: (name, option) => t(option ? `options.${name}.${option}` : `fields.${name}`),
      hint: (item) => t(`hints.${hintOf(item)}`),
      ask: (messages) => aiService.chat(messages),
    })
    return NextResponse.json({
      response: answer.message ?? '',
      extracted_value: answer.value,
      display_value: answer.label,
      detail: answer.detail,
      options: answer.options,
      is_valid: !answer.problem,
      validation_error: answer.problem ?? null,
    })
  } catch (error) {
    console.error('[API /ai/chat] Error:', error)
    return NextResponse.json({ error: 'unavailable' }, { status: 503 })
  }
}
