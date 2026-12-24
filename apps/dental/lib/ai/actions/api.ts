/** POST handler shared by every action. The card calls it when the person says yes. */
import { NextRequest, NextResponse } from 'next/server'
import { getLocale, getTranslations } from 'next-intl/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { formatCurrency } from '@/lib/money'
import { userHasPermission } from '@/lib/permissions'
import { readJson, validateSchema } from '@/lib/validation'
import { laraAccess } from '../access'
import { ClinicDataLoader } from '../data-tools'
import { clinicToday } from '../data-tools/values'
import type { ActionType } from '../types'
import type { ActionChange } from './changes'
import { ActionError, type ActionErrorCode } from './plan'
import { prepareAction, runAction, type ActionContext } from './run'
import { ACTION_PERMISSIONS } from './schemas'
import { numberLocale, type ActionText } from './text'

const requestSchema = z
  .object({
    clinic_id: z.string().uuid(),
    /** Only works out the changes */
    dry_run: z.boolean().optional(),
    suggestion_id: z.string().uuid().optional(),
    /** The changes the card showed */
    shown: z.array(z.record(z.unknown())).optional(),
  })
  .passthrough()

const STATUS: Partial<Record<ActionErrorCode, number>> = {
  SERVICE_NOT_FOUND: 404,
  CATEGORY_NOT_FOUND: 404,
  DATA_CHANGED: 409,
  SAVE_FAILED: 500,
  PARTIALLY_SAVED: 500,
}

/** Reads of one request share the loader, so each table is read once */
export function clinicLoader({ clinicId, userId }: { clinicId: string; userId: string }): ClinicDataLoader {
  return new ClinicDataLoader({
    clinicId,
    supabase: createClient(),
    can: (permission) => userHasPermission(userId, clinicId, permission),
  })
}

/** Texts in the language of the screens, and amounts the way the clinic writes them */
export async function actionContext(
  access: { clinicId: string; userId: string },
  loader = clinicLoader(access)
): Promise<ActionContext> {
  const [translate, language, clinic] = await Promise.all([
    getTranslations('aiAssistant'),
    getLocale(),
    loader.clinic(),
  ])
  return {
    ...access,
    loader,
    today: clinicToday(),
    text: {
      t: translate as unknown as ActionText['t'],
      money: (cents) => formatCurrency(cents, clinic),
      locale: numberLocale(language),
    },
  }
}

export function actionRoute(action: ActionType) {
  return async (request: NextRequest): Promise<Response> => {
    const body = await readJson(request)
    const parsed = 'data' in body ? validateSchema(requestSchema, body.data) : body
    const asked: Partial<z.infer<typeof requestSchema>> = 'data' in parsed ? parsed.data : {}
    const { clinic_id, dry_run, suggestion_id, shown, ...given } = asked

    try {
      // Who is asking goes first: without a session the answer is that, whatever the body has
      const access = await laraAccess(clinic_id, ACTION_PERMISSIONS[action])
      if (access.denied) return access.denied
      if ('error' in parsed) return parsed.error
      const context = await actionContext(access)

      const { params, ...outcome } = dry_run
        ? await prepareAction(action, given, context).then(({ params, ...result }) => ({ params, result }))
        : await runAction(action, given, context, {
            suggestionId: suggestion_id ?? crypto.randomUUID(),
            shown: shown as ActionChange[] | undefined,
          })
      return NextResponse.json({ success: true, data: { action, params, ...outcome } })
    } catch (error) {
      const known = error instanceof ActionError
      if (!known) console.error(`[API /actions] ${action} failed:`, error)
      const { code, message } = known ? error : new ActionError('SAVE_FAILED', 'The action could not be completed.')
      return NextResponse.json({ success: false, error: { code, message } }, { status: STATUS[code] ?? 400 })
    }
  }
}
