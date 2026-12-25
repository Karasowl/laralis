import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { z } from 'zod'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { countWorkspaceCriticalRows, deleteWorkspaceTree } from '@/lib/workspace-lifecycle'
import { readJson, validateSchema } from '@/lib/validation'
import { forbiddenIfMissingWorkspacePermission } from '@/lib/workspace-access'
import {
  getConvexDocumentByLegacyId,
  listConvexDocumentsByWorkspace,
  patchConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { shouldUseConvexOnlyWritePath } from '@/lib/data-backend'

export const dynamic = 'force-dynamic'

const lifecycleSchema = z.object({
  action: z.enum(['resume_setup', 'archive', 'delete_incomplete']),
})

// Not httpOnly: the browser changes them when the person switches clinic.
const CONTEXT_COOKIE = {
  path: '/',
  httpOnly: false,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  maxAge: 60 * 60 * 24 * 30,
} as const

function clearWorkspaceCookies(response: NextResponse) {
  response.cookies.set('workspaceId', '', { path: '/', maxAge: 0 })
  response.cookies.set('clinicId', '', { path: '/', maxAge: 0 })
}

type AnyRow = Record<string, any>

/**
 * Convex-only write path for /api/workspaces/[id]/lifecycle.
 *
 * Mirrors the Supabase handler exactly when DATA_WRITE_MODE_WORKSPACES=convex
 * (Supabase unreachable). The workspace row is read via Convex (the Supabase
 * `.from('workspaces').select()` at the top of POST would throw here), then:
 *   - resume_setup -> patch workspace { status:'draft', setup_last_seen_at,
 *     delete_after:null, updated_at } and resolve the first active clinic.
 *   - archive      -> patch workspace { status:'archived', archived_at,
 *     delete_after:null, updated_at }.
 *   - delete_incomplete -> count critical rows (patients/treatments across the
 *     workspace clinics), then delete the workspace with everything in it.
 *
 * Permission/onboarding guards already ran (and are Convex-aware) before this is
 * called, so this only reproduces the writes + reads the Supabase path performs.
 */
async function handleLifecycleInConvex(
  workspace: { id: string; name?: string | null; owner_id?: string | null; onboarding_completed?: boolean | null; status?: string | null },
  action: 'resume_setup' | 'archive' | 'delete_incomplete',
  now: string,
  cookieStore: ReturnType<typeof cookies>
): Promise<NextResponse> {
  if (action === 'resume_setup') {
    if (workspace.onboarding_completed) {
      return NextResponse.json({ error: 'Completed workspaces do not resume setup' }, { status: 400 })
    }

    const patch = {
      status: 'draft',
      setup_last_seen_at: now,
      delete_after: null,
      updated_at: now,
    }
    await patchConvexDocumentByLegacyId('workspaces', workspace.id, patch)

    const updated = { ...workspace, ...patch }

    const clinics = (await listConvexDocumentsByWorkspace('clinics', workspace.id)) as AnyRow[]
    const firstClinic = clinics
      .filter((clinic) => clinic.is_active !== false)
      .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')))[0]

    const response = NextResponse.json({
      success: true,
      workspace: updated,
      clinic: firstClinic ? { id: firstClinic.id } : null,
    })
    response.cookies.set('workspaceId', workspace.id, CONTEXT_COOKIE)
    if (firstClinic?.id) {
      response.cookies.set('clinicId', String(firstClinic.id), CONTEXT_COOKIE)
    }
    return response
  }

  if (workspace.onboarding_completed) {
    return NextResponse.json(
      { error: 'Use workspace settings to change completed workspaces' },
      { status: 400 }
    )
  }

  if (action === 'archive') {
    const patch = {
      status: 'archived',
      archived_at: now,
      delete_after: null,
      updated_at: now,
    }
    await patchConvexDocumentByLegacyId('workspaces', workspace.id, patch)

    const updated = { ...workspace, ...patch }

    const response = NextResponse.json({ success: true, workspace: updated })
    if (cookieStore.get('workspaceId')?.value === workspace.id) {
      clearWorkspaceCookies(response)
    }
    return response
  }

  // action === 'delete_incomplete'
  const counts = await countWorkspaceCriticalRows(workspace.id)
  if (counts.hasCriticalData) {
    return NextResponse.json(
      {
        error: 'Incomplete workspace contains patient or treatment data. Archive it instead of deleting it.',
        code: 'WORKSPACE_HAS_CRITICAL_DATA',
        counts,
      },
      { status: 409 }
    )
  }

  await deleteWorkspaceTree(workspace.id)

  const response = NextResponse.json({ success: true, deleted: true })
  if (cookieStore.get('workspaceId')?.value === workspace.id) {
    clearWorkspaceCookies(response)
  }
  return response
}

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const cookieStore = cookies()
    const supabase = createClient(cookieStore)

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const bodyResult = await readJson(request)
    if ('error' in bodyResult) return bodyResult.error

    const parsed = validateSchema(lifecycleSchema, bodyResult.data)
    if ('error' in parsed) return parsed.error

    const convexOnly = shouldUseConvexOnlyWritePath('workspaces')

    let workspace: {
      id: string
      name?: string | null
      owner_id?: string | null
      onboarding_completed?: boolean | null
      status?: string | null
    } | null = null

    if (convexOnly) {
      // Supabase is unreachable in convex-only mode: read the workspace from Convex
      // (the Supabase `.from('workspaces').select()` would throw here).
      const convexWorkspace = (await getConvexDocumentByLegacyId('workspaces', params.id)) as
        | Record<string, any>
        | null
      if (convexWorkspace) {
        workspace = {
          id: String(convexWorkspace.id ?? convexWorkspace.legacyId ?? params.id),
          name: convexWorkspace.name ?? null,
          owner_id: convexWorkspace.owner_id ?? null,
          onboarding_completed: convexWorkspace.onboarding_completed ?? null,
          status: convexWorkspace.status ?? null,
        }
      }
    } else {
      const { data, error: workspaceError } = await supabaseAdmin
        .from('workspaces')
        .select('id, name, owner_id, onboarding_completed, status')
        .eq('id', params.id)
        .single()
      if (!workspaceError && data) workspace = data
    }

    if (!workspace) {
      return NextResponse.json({ error: 'Workspace not found or unauthorized' }, { status: 404 })
    }

    const forbidden = await forbiddenIfMissingWorkspacePermission(user.id, params.id, 'settings.edit')
    if (forbidden) return forbidden

    const now = new Date().toISOString()

    if (convexOnly) {
      return handleLifecycleInConvex(workspace, parsed.data.action, now, cookieStore)
    }

    if (parsed.data.action === 'resume_setup') {
      if (workspace.onboarding_completed) {
        return NextResponse.json({ error: 'Completed workspaces do not resume setup' }, { status: 400 })
      }

      const { data: updated, error: updateError } = await supabaseAdmin
        .from('workspaces')
        .update({
          status: 'draft',
          setup_last_seen_at: now,
          delete_after: null,
          updated_at: now,
        })
        .eq('id', workspace.id)
        .select()
        .single()

      if (updateError) {
        return NextResponse.json({ error: 'Failed to resume setup', details: updateError.message }, { status: 500 })
      }

      const { data: firstClinic } = await supabaseAdmin
        .from('clinics')
        .select('id')
        .eq('workspace_id', workspace.id)
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()

      const response = NextResponse.json({ success: true, workspace: updated, clinic: firstClinic ?? null })
      response.cookies.set('workspaceId', workspace.id, CONTEXT_COOKIE)
      if (firstClinic?.id) {
        response.cookies.set('clinicId', firstClinic.id, CONTEXT_COOKIE)
      }
      return response
    }

    if (workspace.onboarding_completed) {
      return NextResponse.json(
        { error: 'Use workspace settings to change completed workspaces' },
        { status: 400 }
      )
    }

    if (parsed.data.action === 'archive') {
      const { data: updated, error: updateError } = await supabaseAdmin
        .from('workspaces')
        .update({
          status: 'archived',
          archived_at: now,
          delete_after: null,
          updated_at: now,
        })
        .eq('id', workspace.id)
        .select()
        .single()

      if (updateError) {
        return NextResponse.json({ error: 'Failed to archive workspace', details: updateError.message }, { status: 500 })
      }

      const response = NextResponse.json({ success: true, workspace: updated })
      if (cookieStore.get('workspaceId')?.value === workspace.id) {
        clearWorkspaceCookies(response)
      }
      return response
    }

    const counts = await countWorkspaceCriticalRows(workspace.id)
    if (counts.hasCriticalData) {
      return NextResponse.json(
        {
          error: 'Incomplete workspace contains patient or treatment data. Archive it instead of deleting it.',
          code: 'WORKSPACE_HAS_CRITICAL_DATA',
          counts,
        },
        { status: 409 }
      )
    }

    await deleteWorkspaceTree(workspace.id)

    const response = NextResponse.json({ success: true, deleted: true })
    if (cookieStore.get('workspaceId')?.value === workspace.id) {
      clearWorkspaceCookies(response)
    }
    return response
  } catch (error) {
    console.error('[workspace-lifecycle] Unexpected error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
