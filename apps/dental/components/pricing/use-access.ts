import { usePermissions } from '@/hooks/use-permissions'
import type { Permission } from '@/lib/permissions/types'

/**
 * What the person can do in the screens of costs. When the permissions could not be read nothing is
 * denied: a dropped signal is not a missing permission, and the server checks every request anyway.
 */
export function useAccess() {
  const { can, loading, error } = usePermissions()
  return { loading, allowed: (permission: Permission) => Boolean(error) || can(permission) }
}
