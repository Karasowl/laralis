import { usePermissions } from '@/hooks/use-permissions'
import type { Permission } from '@/lib/permissions/types'

export type IsAllowed = (permission: Permission) => boolean

/**
 * Whether to offer an action to this person. Until it is known everything is offered, and also when
 * the permissions could not be read: the server is the one that decides.
 */
export function useAllowed(): IsAllowed {
  const { can, loading, error } = usePermissions()
  return (permission) => loading || error !== null || can(permission)
}
