import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, isUsingServiceRole } from '@/lib/supabaseAdmin';
import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { clinicError, isAnotherClinic, permissionError, unexpectedError } from '@/app/api/assets/clinic-error';
import { resolveClinicContext } from '@/lib/clinic';
import { createClient } from '@/lib/supabase/server';
import { forbiddenIfMissingPermission } from '@/lib/permissions';
import { readJson } from '@/lib/validation';
import { patchConvexDocumentByLegacyId } from '@/lib/convex/server';
import { shouldUseConvexOnlyWritePath, shouldWriteConvexData } from '@/lib/data-backend';
import { categoryPermission, categoryTypeOf, codeFromName, deleteCategory, findCategory, findSameName, readName, renameCategory, shownName } from '../category-store';

export const dynamic = 'force-dynamic'

export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const cookieStore = cookies();
    const supabase = createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const clinicContext = await resolveClinicContext({ requestedClinicId: searchParams.get('clinicId'), cookieStore });
    if ('error' in clinicContext) {
      return clinicError(clinicContext.error);
    }
    const { clinicId } = clinicContext;
    const typeCode = (searchParams.get('type') || 'services') as 'services' | 'supplies' | 'expenses' | 'assets';
    const forbidden = await forbiddenIfMissingPermission(
      user.id,
      clinicId,
      categoryPermission(typeCode, 'edit')
    );
    if (forbidden || isAnotherClinic(searchParams.get('clinicId'), clinicId)) return permissionError();

    const bodyResult = await readJson(request);
    if ('error' in bodyResult) {
      return bodyResult.error;
    }
    const t = await getTranslations('categories.errors');
    const named = readName(bodyResult.data);
    if ('problem' in named) {
      return NextResponse.json({ error: t(named.problem) }, { status: 400 });
    }
    const newNameRaw = named.name;
    const newCode = codeFromName(newNameRaw);

    if (shouldUseConvexOnlyWritePath('categories')) {
      const cat = await findCategory(params.id, clinicId)
      if (!cat) return NextResponse.json({ error: t('not_found') }, { status: 404 })
      const type = await categoryTypeOf(cat, clinicId, typeCode)
      const forbiddenType = await forbiddenIfMissingPermission(user.id, clinicId, categoryPermission(type, 'edit'))
      if (forbiddenType) return forbiddenType
      const same = await findSameName(clinicId, type, newNameRaw, params.id)
      if (same) return NextResponse.json({ error: t('duplicate', { name: shownName(same) }) }, { status: 409 })
      return NextResponse.json({ data: await renameCategory(clinicId, type, cat, newNameRaw) })
    }

    const db = isUsingServiceRole ? supabaseAdmin : createClient();
    // Fetch category
    const { data: cat, error: catErr } = await db
      .from('categories')
      .select('id, clinic_id, is_system, name, display_name, category_type_id')
      .eq('id', params.id)
      .maybeSingle();
    if (catErr || !cat) return NextResponse.json({ error: 'Category not found' }, { status: 404 });

    const nameToMatch = (cat as any).display_name || (cat as any).name;

    // System category protection: do not edit the global row
    if (!cat.clinic_id || cat.is_system) {
      // Create a clinic-level override with the new name
      // Resolve type in legacy mapping
      const typeMap: Record<string, string> = {
        services: 'service', supplies: 'supply', expenses: 'fixed_cost', assets: 'asset'
      };
      const legacyType = typeMap[typeCode] || 'service';

      // Try new schema first (requires category_types)
      let inserted: any = null;
      const { data: typeRow } = await db
        .from('category_types')
        .select('id')
        .eq('clinic_id', clinicId)
        .eq('code', typeCode)
        .maybeSingle();
      if (typeRow?.id) {
        const { data, error } = await db
          .from('categories')
          .insert({
            clinic_id: clinicId,
            category_type_id: typeRow.id,
            code: newCode,
            name: newNameRaw,
            description: null,
            is_system: false,
            is_active: true,
            display_order: 0,
            metadata: {}
          } as any)
          .select()
          .single();
        if (!error) inserted = data;
      }
      if (!inserted) {
        // Legacy schema insert
        const { data, error } = await db
          .from('categories')
          .insert({
            clinic_id: clinicId,
            entity_type: legacyType,
            name: newCode,
            display_name: newNameRaw,
            is_system: false,
            is_active: true,
            display_order: 999
          } as any)
          .select()
          .single();
        if (error) {
          if ((error as any).code === '23505') {
            return NextResponse.json({ error: 'Category already exists' }, { status: 400 });
          }
          console.error('Error creating override category:', error);
          return NextResponse.json({ error: 'Failed to update category' }, { status: 500 });
        }
        inserted = data;
      }

      // Remap entities for this clinic from old name to new name
      if (nameToMatch) {
        const table = typeCode === 'services' ? 'services' : (typeCode === 'supplies' ? 'supplies' : (typeCode === 'expenses' ? 'expenses' : null));
        if (table) {
          await db
            .from(table)
            .update({ category: newNameRaw } as any)
            .eq('clinic_id', clinicId)
            .eq('category', nameToMatch);
        }
      }

      return NextResponse.json({ data: inserted });
    }

    // Update clinic category row directly
    let updatePayload: any = {};
    if ((cat as any).category_type_id !== undefined) {
      // New schema: update name/code
      updatePayload = { name: newNameRaw, code: newCode };
    } else {
      // Legacy schema: update name (code) and display_name
      updatePayload = { name: newCode, display_name: newNameRaw };
    }

    const { data: updated, error: updErr } = await db
      .from('categories')
      .update(updatePayload)
      .eq('id', params.id)
      .select()
      .single();
    if (updErr) return NextResponse.json({ error: 'Failed to update category' }, { status: 500 });

    if (updated && shouldWriteConvexData('categories')) {
      try {
        await patchConvexDocumentByLegacyId('categories', params.id, updated as Record<string, unknown>)
      } catch (convexError) {
        console.error('[categories PUT] Convex mirror failed:', convexError)
      }
    }

    // Remap entities for this clinic
    if (nameToMatch) {
      const table = typeCode === 'services' ? 'services' : (typeCode === 'supplies' ? 'supplies' : (typeCode === 'expenses' ? 'expenses' : null));
      if (table) {
        await db
          .from(table)
          .update({ category: newNameRaw } as any)
          .eq('clinic_id', clinicId)
          .eq('category', nameToMatch);
      }
    }

    return NextResponse.json({ data: updated });
  } catch (error) {
    console.error('Unexpected error in PUT /api/categories/[id]:', error);
    return unexpectedError();
  }
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const cookieStore = cookies();
    const supabase = createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const clinicContext = await resolveClinicContext({ requestedClinicId: searchParams.get('clinicId'), cookieStore });
    if ('error' in clinicContext) {
      return clinicError(clinicContext.error);
    }
    const { clinicId } = clinicContext;
    const typeCode = (searchParams.get('type') || 'services') as 'services' | 'supplies' | 'expenses' | 'assets';
    const forbidden = await forbiddenIfMissingPermission(
      user.id,
      clinicId,
      categoryPermission(typeCode, 'edit')
    );
    if (forbidden || isAnotherClinic(searchParams.get('clinicId'), clinicId)) return permissionError();

    const db = isUsingServiceRole ? supabaseAdmin : createClient();

    if (shouldUseConvexOnlyWritePath('categories')) {
      const cat = await findCategory(params.id, clinicId)
      if (!cat) {
        const t = await getTranslations('categories.errors')
        return NextResponse.json({ error: t('not_found') }, { status: 404 })
      }
      const type = await categoryTypeOf(cat, clinicId, typeCode)
      const forbiddenType = await forbiddenIfMissingPermission(user.id, clinicId, categoryPermission(type, 'edit'))
      if (forbiddenType) return forbiddenType
      await deleteCategory(clinicId, type, cat)
      return NextResponse.json({ data: { id: params.id, [cat.clinic_id ? 'deleted' : 'remapped']: true } })
    }

    // Load category
    const { data: cat } = await db
      .from('categories')
      .select('id, clinic_id, is_system, name, display_name')
      .eq('id', params.id)
      .maybeSingle();
    if (!cat) return NextResponse.json({ error: 'Category not found' }, { status: 404 });

    const nameToMatch = (cat as any).display_name || (cat as any).name;

    // Do not delete global system categories
    if (!cat.clinic_id || cat.is_system) {
      // Just remap services in this clinic to default 'otros'
      const table = typeCode === 'services' ? 'services' : (typeCode === 'supplies' ? 'supplies' : (typeCode === 'expenses' ? 'expenses' : null));
      const defaultName = typeCode === 'expenses' ? 'Otros' : 'otros';
      if (table) {
        await db
          .from(table)
          .update({ category: defaultName } as any)
          .eq('clinic_id', clinicId)
          .eq('category', nameToMatch);
      }
      return NextResponse.json({ data: { id: params.id, remapped: true } });
    }

    // Prefer soft delete
    const { error: delErr } = await db
      .from('categories')
      .update({ is_active: false })
      .eq('id', params.id);
    if (delErr) return NextResponse.json({ error: 'Failed to delete category' }, { status: 500 });

    if (shouldWriteConvexData('categories')) {
      try {
        await patchConvexDocumentByLegacyId('categories', params.id, {
          is_active: false,
          updated_at: new Date().toISOString(),
        })
      } catch (convexError) {
        console.error('[categories DELETE] Convex mirror failed:', convexError)
      }
    }

    // Remap entities to default
    if (nameToMatch) {
      const table = typeCode === 'services' ? 'services' : (typeCode === 'supplies' ? 'supplies' : (typeCode === 'expenses' ? 'expenses' : null));
      const defaultName = typeCode === 'expenses' ? 'Otros' : 'otros';
      if (table) {
        await db
          .from(table)
          .update({ category: defaultName } as any)
          .eq('clinic_id', clinicId)
          .eq('category', nameToMatch);
      }
    }

    return NextResponse.json({ data: { id: params.id, deleted: true } });
  } catch (error) {
    console.error('Unexpected error in DELETE /api/categories/[id]:', error);
    return unexpectedError();
  }
}
