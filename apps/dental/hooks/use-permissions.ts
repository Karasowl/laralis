'use client';

import { useCallback, useMemo } from 'react';
import { useApi } from '@/hooks/use-api';
import { useWorkspace } from '@/contexts/workspace-context';
import { getJson } from '@/lib/api/browser';
import type { EffectivePermissions } from '@/lib/permissions/effective';
import type { Permission, PermissionMap, WorkspaceRole } from '@/lib/permissions/types';

const SUPER_ROLES: WorkspaceRole[] = ['owner', 'super_admin'];
const ADMIN_ROLES: WorkspaceRole[] = [...SUPER_ROLES, 'admin'];
const NO_PERMISSIONS: PermissionMap = {};

/**
 * Hook to get and check user permissions in the active clinic. They come with the session, so every
 * component that asks shares the same answer and none of them sends a request.
 *
 * @example
 * const { can, canAll, canAny, loading } = usePermissions();
 *
 * if (can('patients.create')) {
 *   // Show create patient button
 * }
 *
 * if (canAny(['expenses.view', 'financial_reports.view'])) {
 *   // Show finance section
 * }
 */
export function usePermissions() {
  const session = useWorkspace();
  // Outside the provider there is no session to read them from, so they are asked for on their own.
  const isAlone = session.access === undefined;
  const own = useApi<EffectivePermissions>(isAlone ? '/api/permissions/my' : null, { autoFetch: true });

  const access = (isAlone ? own.data : session.access) ?? null;
  // Not being able to read them is an error, which is not the same as having no permission.
  const error = (isAlone ? own.error : session.error) ?? null;
  const refetch = isAlone ? own.refetch : session.refreshUser;
  // After changing the clinic, what is known is about the previous one.
  const isUnknown = isAlone ? own.data === null : session.loading || (session.currentClinic !== null && access === null);
  const loading = error === null && isUnknown;

  const workspaceRole = access?.workspaceRole ?? null;
  const clinicRole = access?.clinicRole ?? null;
  const permissions = access?.permissions ?? NO_PERMISSIONS;
  const isSuperUser = workspaceRole !== null && SUPER_ROLES.includes(workspaceRole);
  const isAdmin = (workspaceRole !== null && ADMIN_ROLES.includes(workspaceRole)) || clinicRole === 'admin';

  /** Check if user has a specific permission. Owners have all of them. */
  const can = useCallback(
    (permission: Permission): boolean => isSuperUser || permissions[permission] === true,
    [isSuperUser, permissions]
  );

  return useMemo(
    () => ({
      // Data
      workspaceRole,
      clinicRole,
      permissions,

      // Permission checks
      can,
      canAll: (list: Permission[]): boolean => list.every(can),
      canAny: (list: Permission[]): boolean => list.some(can),
      cannot: (permission: Permission): boolean => !can(permission),

      // Role checks
      isAdmin,
      isSuperUser,

      // State
      loading,
      error,
      refetch,
    }),
    [workspaceRole, clinicRole, permissions, can, isAdmin, isSuperUser, loading, error, refetch]
  );
}

/**
 * Shorthand hook to check a single permission
 *
 * @example
 * const canCreatePatient = useCanDo('patients.create');
 */
export function useCanDo(permission: Permission): boolean {
  const { can, loading } = usePermissions();

  if (loading) return false;
  return can(permission);
}

/**
 * Hook to check permission via API (for server-side validation)
 * Use this when you need to verify permission before an action
 *
 * @example
 * const { check, checking } = usePermissionCheck();
 *
 * const handleDelete = async () => {
 *   const allowed = await check('patients.delete');
 *   if (!allowed) {
 *     toast.error('No tienes permiso');
 *     return;
 *   }
 *   // proceed with delete
 * };
 */
export function usePermissionCheck() {
  const check = async (
    permission: Permission,
    options?: { clinicId?: string }
  ): Promise<boolean> => {
    const params = new URLSearchParams({ permission });
    if (options?.clinicId) params.set('clinicId', options.clinicId);
    try {
      const answer = await getJson<{ allowed?: boolean }>(`/api/permissions/check?${params}`);
      return answer.allowed === true;
    } catch {
      return false;
    }
  };

  return { check };
}
