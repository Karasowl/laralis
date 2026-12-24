import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { z } from 'zod';
import { readJson, validateSchema } from '@/lib/validation';
import { forbiddenIfMissingWorkspacePermission } from '@/lib/workspace-access';
import { shouldUseConvexOnlyWritePath } from '@/lib/data-backend';
import {
  getConvexDocumentByLegacyId,
  listConvexDocumentsByWorkspace,
  listConvexTable,
  patchConvexDocumentByLegacyId,
} from '@/lib/convex/server';
import { deleteWorkspaceTree } from '@/lib/workspace-lifecycle';

export const dynamic = 'force-dynamic'

type AnyRow = Record<string, any>

const updateWorkspaceSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  onboarding_completed: z.boolean().optional(),
  onboarding_step: z.number().int().nonnegative().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'No fields to update',
});


export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const cookieStore = cookies();
    
    const supabase = createClient(cookieStore);

    // Verificar autenticación
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const bodyResult = await readJson(request);
    if ('error' in bodyResult) {
      return bodyResult.error;
    }
    const parsed = validateSchema(updateWorkspaceSchema, bodyResult.data);
    if ('error' in parsed) {
      return parsed.error;
    }
    const { name, description, onboarding_completed, onboarding_step } = parsed.data;

    // Build the same partial update both backends apply.
    const buildUpdateData = () => {
      const updateData: any = {
        updated_at: new Date().toISOString()
      };
      if (name !== undefined) updateData.name = name;
      if (description !== undefined) updateData.description = description;
      if (onboarding_completed !== undefined) {
        const completed = Boolean(onboarding_completed);
        updateData.onboarding_completed = completed;
        updateData.status = completed ? 'active' : 'draft';
        if (completed) {
          updateData.setup_completed_at = updateData.updated_at;
          updateData.setup_last_seen_at = updateData.updated_at;
          updateData.delete_after = null;
          updateData.archived_at = null;
          updateData.pending_deletion_at = null;
        }
      }
      if (onboarding_step !== undefined) updateData.onboarding_step = Number(onboarding_step);
      return updateData;
    };

    // Convex-only write path: Supabase is unreachable, so resolve the workspace,
    // permission gate, and patch entirely against Convex. Mirrors the Supabase
    // branch's existence check (404), owner constraint (.eq('owner_id', user.id)),
    // partial update and response shape.
    if (shouldUseConvexOnlyWritePath('workspaces')) {
      const existing = (await getConvexDocumentByLegacyId('workspaces', params.id)) as AnyRow | null;
      if (!existing || existing.owner_id !== user.id) {
        return NextResponse.json(
          { error: 'Workspace not found or unauthorized' },
          { status: 404 }
        );
      }

      const forbidden = await forbiddenIfMissingWorkspacePermission(user.id, params.id, 'settings.edit');
      if (forbidden) return forbidden;

      const updateData = buildUpdateData();
      await patchConvexDocumentByLegacyId('workspaces', params.id, updateData);

      const updated = (await getConvexDocumentByLegacyId('workspaces', params.id)) as AnyRow | null;
      // Strip Convex bookkeeping fields so the response mirrors the Supabase row shape.
      if (updated) {
        const { _id, _creationTime, legacyId, legacyTable, ...rest } = updated;
        return NextResponse.json(rest);
      }
      return NextResponse.json({ ...existing, ...updateData });
    }

    // Verificar que el workspace existe y que el usuario puede editar settings
    const { data: existingWorkspace, error: fetchError } = await supabaseAdmin
      .from('workspaces')
      .select('id, owner_id')
      .eq('id', params.id)
      .single();

    if (fetchError || !existingWorkspace) {
      return NextResponse.json(
        { error: 'Workspace not found or unauthorized' },
        { status: 404 }
      );
    }

    const forbidden = await forbiddenIfMissingWorkspacePermission(user.id, params.id, 'settings.edit');
    if (forbidden) return forbidden;

    // Actualizar el workspace
    const updateData = buildUpdateData();

    const { data: workspace, error: updateError } = await supabaseAdmin
      .from('workspaces')
      .update(updateData)
      .eq('id', params.id)
      .eq('owner_id', user.id)
      .select()
      .single();

    if (updateError) {
      console.error('Error updating workspace:', updateError);
      return NextResponse.json(
        { error: 'Failed to update workspace', details: updateError.message },
        { status: 500 }
      );
    }

    return NextResponse.json(workspace);
  } catch (error) {
    console.error('Unexpected error in PUT /api/workspaces/[id]:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const cookieStore = cookies();

    const supabase = createClient(cookieStore);

    // Verificar autenticación
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Convex-only write path: Supabase is unreachable, so resolve the workspace,
    // replicate the owner gate + "last workspace with clinics" business rule, and
    // delete the workspace with everything in it (deleteWorkspaceTree).
    if (shouldUseConvexOnlyWritePath('workspaces')) {
      const existing = (await getConvexDocumentByLegacyId('workspaces', params.id)) as AnyRow | null;
      if (!existing) {
        return NextResponse.json(
          { error: 'Workspace not found or unauthorized' },
          { status: 404 }
        );
      }

      if (existing.owner_id !== user.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      // Check if there are other workspaces (owned by this user) that have clinics.
      const allWorkspaces = (await listConvexTable('workspaces')) as AnyRow[];
      const otherWorkspaces = (allWorkspaces || []).filter(
        (ws) => ws.owner_id === user.id && String(ws.id ?? ws.legacyId) !== params.id
      );

      let hasOtherWorkspacesWithClinics = false;
      for (const ws of otherWorkspaces) {
        const wsId = String(ws.id ?? ws.legacyId);
        const clinics = (await listConvexDocumentsByWorkspace('clinics', wsId)) as AnyRow[];
        if ((clinics || []).length > 0) {
          hasOtherWorkspacesWithClinics = true;
          break;
        }
      }

      // Business rule: Cannot delete workspace if it's the last one with clinics
      if (!hasOtherWorkspacesWithClinics) {
        return NextResponse.json(
          {
            error: 'Cannot delete the last workspace with clinics. Create another workspace with at least one clinic first.',
            code: 'LAST_WORKSPACE'
          },
          { status: 400 }
        );
      }

      await deleteWorkspaceTree(params.id);

      const currentWorkspaceId = cookieStore.get('workspaceId')?.value;
      if (currentWorkspaceId === params.id) {
        const response = NextResponse.json({ success: true });
        response.cookies.delete('workspaceId');
        response.cookies.delete('clinicId');
        return response;
      }

      return NextResponse.json({ success: true });
    }

    // Verificar que el workspace existe. El borrado destructivo queda limitado al owner.
    const { data: existingWorkspace, error: fetchError } = await supabaseAdmin
      .from('workspaces')
      .select('id, owner_id')
      .eq('id', params.id)
      .single();

    if (fetchError || !existingWorkspace) {
      return NextResponse.json(
        { error: 'Workspace not found or unauthorized' },
        { status: 404 }
      );
    }

    if (existingWorkspace.owner_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Check if there are other workspaces with clinics for this user
    const { data: otherWorkspaces, error: wsErr } = await supabaseAdmin
      .from('workspaces')
      .select('id')
      .eq('owner_id', user.id)
      .neq('id', params.id);

    if (wsErr) {
      return NextResponse.json(
        { error: 'Failed to check other workspaces', details: wsErr.message },
        { status: 500 }
      );
    }

    let hasOtherWorkspacesWithClinics = false;
    if (otherWorkspaces && otherWorkspaces.length > 0) {
      for (const ws of otherWorkspaces) {
        const { count, error: countErr } = await supabaseAdmin
          .from('clinics')
          .select('id', { count: 'exact', head: true })
          .eq('workspace_id', ws.id);

        if (!countErr && count && count > 0) {
          hasOtherWorkspacesWithClinics = true;
          break;
        }
      }
    }

    // Business rule: Cannot delete workspace if it's the last one with clinics
    if (!hasOtherWorkspacesWithClinics) {
      return NextResponse.json(
        {
          error: 'Cannot delete the last workspace with clinics. Create another workspace with at least one clinic first.',
          code: 'LAST_WORKSPACE'
        },
        { status: 400 }
      );
    }

    // Eliminar el workspace (esto también eliminará las clínicas asociadas por cascade)
    const { error: deleteError } = await supabaseAdmin
      .from('workspaces')
      .delete()
      .eq('id', params.id)
      .eq('owner_id', user.id);

    if (deleteError) {
      console.error('Error deleting workspace:', deleteError);
      return NextResponse.json(
        { error: 'Failed to delete workspace', details: deleteError.message },
        { status: 500 }
      );
    }

    // Si el workspace eliminado era el actual, limpiar la cookie
    const currentWorkspaceId = cookieStore.get('workspaceId')?.value;
    if (currentWorkspaceId === params.id) {
      const response = NextResponse.json({ success: true });
      response.cookies.delete('workspaceId');
      response.cookies.delete('clinicId');
      return response;
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Unexpected error in DELETE /api/workspaces/[id]:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
