/**
 * Saves what the person confirmed, once and whole.
 *
 * SECURITY: the caller checks before that the person belongs to the clinic and may do the action.
 */
import { createHash } from 'crypto'
import {
  decodeConvexValue,
  deleteConvexDocumentByLegacyId,
  getConvexDocumentByLegacyId,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { createMirroredSupabaseClient } from '@/lib/convex/supabase-runtime-mirror'
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath } from '@/lib/data-backend'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import type { Row } from '../snapshot/rows'
import { ActionError, type PlannedWrite } from './plan'

const database = () => createMirroredSupabaseClient(supabaseAdmin)

/**
 * Id of the record that one suggestion creates. The browser sends the suggestion id, so it is
 * mixed with the clinic: nobody can point it at a record that already exists.
 */
export function idFor(purpose: string, clinicId: string, suggestionId: string): string {
  const hex = createHash('sha256').update(`${purpose}:${clinicId}:${suggestionId}`).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

async function insertRow(table: string, row: Row) {
  if (shouldUseConvexOnlyWritePath(table)) {
    await upsertConvexDocumentByLegacyId(table, String(row.id), row)
    return
  }
  const { error } = await database().from(table).upsert(row)
  if (error) throw new Error(`Failed to save ${table}: ${error.message}`)
}

async function patchRow(table: string, id: string, clinicId: string, patch: Row) {
  if (shouldUseConvexOnlyWritePath(table)) {
    await patchConvexDocumentByLegacyId(table, id, patch)
    return
  }
  const { error } = await database().from(table).update(patch).eq('id', id).eq('clinic_id', clinicId)
  if (error) throw new Error(`Failed to save ${table}: ${error.message}`)
}

async function savedAt(table: string, id: string): Promise<unknown> {
  if (shouldUseConvexOnlyWritePath(table)) return ((await getConvexDocumentByLegacyId(table, id)) as Row | null)?.updated_at
  const { data, error } = await database().from(table).select('updated_at').eq('id', id).maybeSingle()
  if (error) throw new Error(`Failed to read ${table}: ${error.message}`)
  return data?.updated_at
}

async function deleteRow(table: string, id: string, clinicId: string) {
  if (shouldUseConvexOnlyWritePath(table)) {
    await deleteConvexDocumentByLegacyId(table, id)
    return
  }
  const { error } = await database().from(table).delete().eq('id', id).eq('clinic_id', clinicId)
  if (error) throw new Error(`Failed to delete from ${table}: ${error.message}`)
}

/**
 * Saves the whole plan or nothing: when one record fails, all go back to how they were. The one that
 * failed too, because it may be saved and only its answer got lost. What another try of the same card
 * or another person saved since then stays.
 */
export async function saveWrites(writes: PlannedWrite[], clinicId: string, suggestionId: string): Promise<void> {
  const now = new Date().toISOString()
  const newId = (table: string) => idFor(table, clinicId, suggestionId)
  const results = await Promise.allSettled(
    writes.map((write) =>
      write.insert
        ? insertRow(write.table, {
            ...write.insert,
            id: newId(write.table),
            clinic_id: clinicId,
            created_at: now,
            updated_at: now,
          })
        : patchRow(write.table, write.id, clinicId, { ...write.patch, updated_at: now })
    )
  )
  const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
  if (!failed) return

  console.error('[Lara actions] Could not save:', failed.reason)
  if (await findDoneAction(clinicId, suggestionId).catch(() => null)) return
  const undone = await Promise.allSettled(
    writes.map(async (write) => {
      const id = write.id ?? newId(write.table)
      if ((await savedAt(write.table, id)) !== now) return
      await (write.insert ? deleteRow(write.table, id, clinicId) : patchRow(write.table, id, clinicId, write.undo))
    })
  )
  if (undone.some((result) => result.status === 'rejected')) {
    throw new ActionError('PARTIALLY_SAVED', 'Some records may be saved and could not be restored.')
  }
  throw new ActionError('SAVE_FAILED', 'Nothing was saved.')
}

export interface ActionLog {
  action_type: string
  user_id: string
  params: unknown
  result: { message: string; [detail: string]: unknown }
}

/** The record of a suggestion that was already carried out in this clinic, if any */
export async function findDoneAction(clinicId: string, suggestionId: string): Promise<ActionLog | null> {
  const id = idFor('action_logs', clinicId, suggestionId)
  if (shouldReturnConvexData('action_logs')) {
    const row = await getConvexDocumentByLegacyId('action_logs', id)
    return row ? (decodeConvexValue(row) as ActionLog) : null
  }
  const { data } = await supabaseAdmin.from('action_logs').select('*').eq('id', id).maybeSingle()
  return (data as ActionLog) ?? null
}

/** Audit trail. The action is already saved, so a failure here is only reported */
export async function logAction(clinicId: string, suggestionId: string, log: ActionLog): Promise<void> {
  const now = new Date().toISOString()
  try {
    await insertRow('action_logs', {
      id: idFor('action_logs', clinicId, suggestionId),
      clinic_id: clinicId,
      ...log,
      success: true,
      error_code: null,
      error_message: null,
      error_details: null,
      dry_run: false,
      executed_at: now,
      created_at: now,
    })
  } catch (error) {
    console.error('[Lara actions] Could not write the audit log:', error)
  }
}
