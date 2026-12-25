import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getCurrentUser } from '@/lib/auth/current-user'
import { readJson } from '@/lib/validation'
import { forbiddenIfMissingWorkspacePermission, getAccessibleWorkspaceIds } from '@/lib/workspace-access'

const MAX_FILE_BYTES = 100 * 1024 * 1024

/**
 * Who may import, and what they sent. An import always creates a workspace of their own, so it
 * is enough to have the permission in one of theirs, or to have none yet.
 */
export async function importRequest(
  request: NextRequest
): Promise<{ user: { id: string; email?: string }; body: unknown } | { error: NextResponse }> {
  const { user } = await getCurrentUser(cookies())
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (Number(request.headers.get('content-length')) > MAX_FILE_BYTES) {
    return { error: NextResponse.json({ error: 'File too large', code: 'TOO_LARGE' }, { status: 413 }) }
  }

  const workspaceIds = await getAccessibleWorkspaceIds(user.id)
  const answers = await Promise.all(
    workspaceIds.map((workspaceId) => forbiddenIfMissingWorkspacePermission(user.id, workspaceId, 'export_import.import'))
  )
  if (answers.length > 0 && answers.every(Boolean)) return { error: answers[0]! }

  const body = await readJson(request)
  return 'error' in body ? { error: body.error } : { user, body: body.data }
}
