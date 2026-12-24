import { upsertConvexDocumentByLegacyId } from '@/lib/convex/server'

/** Leaves a trace of who took the data out or brought it in. Not saving it does not undo the work. */
export async function recordTransfer(
  action: 'export' | 'import',
  workspaceId: string,
  user: { id: string; email?: string },
  details: Record<string, unknown>
) {
  const id = crypto.randomUUID()
  await upsertConvexDocumentByLegacyId('workspace_activity', id, {
    id,
    workspace_id: workspaceId,
    user_id: user.id,
    user_email: user.email ?? null,
    action,
    entity_type: 'workspace',
    entity_id: workspaceId,
    details,
    created_at: new Date().toISOString(),
  }).catch((error) => console.error(`[export] The ${action} was not recorded`, error))
}
