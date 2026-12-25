'use client'

import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { Checkbox } from '@/components/ui/checkbox'
import { getClinicRolePermissions, getWorkspaceRolePermissions } from '@/lib/permissions/role-templates'
import {
  getAllPermissions,
  getAllPermissionsForResource,
  getPermissionCategories,
  type ClinicRole,
  type Permission,
  type PermissionMap,
  type Role,
  type RoleScope,
  type WorkspaceRole,
} from '@/lib/permissions/types'
import { cn } from '@/lib/utils'

/**
 * Nothing in the app depends on these yet, so their box would change nothing. What was stored for them stays.
 * Seeing the quotes is not here: Lara asks for it before she answers about them.
 */
const WITHOUT_EFFECT = new Set<Permission>([
  'quotes.create',
  'quotes.edit',
  'quotes.delete',
  'quotes.send',
  'supplies.manage_stock',
  'financial_reports.export',
  'leads.create',
  'leads.edit',
  'leads.delete',
])

const OFFERED = getPermissionCategories().map(({ key, resources }) => ({
  key,
  resources: resources
    .map((resource) => ({
      resource,
      permissions: getAllPermissionsForResource(resource).filter((permission) => !WITHOUT_EFFECT.has(permission)),
    }))
    .filter(({ permissions }) => permissions.length > 0),
}))

interface PermissionMatrixProps {
  baseRole: Role | null
  scope: RoleScope
  /** What a custom role adds to its base role or takes from it. */
  inherited?: PermissionMap | null
  /** What changes for this person or role. Only the differences are kept. */
  overrides: PermissionMap | null
  onChange: (overrides: PermissionMap | null) => void
  disabled?: boolean
  /** Nobody can give a permission that they do not have. */
  canGrant?: (permission: Permission) => boolean
}

function permissionsOf(role: Role | null, scope: RoleScope): PermissionMap {
  if (!role) return {}
  if (role === 'owner' || role === 'super_admin') {
    return Object.fromEntries(getAllPermissions().map((permission) => [permission, true]))
  }
  return scope === 'clinic'
    ? getClinicRolePermissions(role as ClinicRole)
    : getWorkspaceRolePermissions(role as WorkspaceRole)
}

export function PermissionMatrix({
  baseRole,
  scope,
  inherited,
  overrides,
  onChange,
  disabled = false,
  canGrant = () => true,
}: PermissionMatrixProps) {
  const t = useTranslations('permissions')
  const base = useMemo(() => ({ ...permissionsOf(baseRole, scope), ...inherited }), [baseRole, scope, inherited])

  const toggle = (permission: Permission, allowed: boolean) => {
    const next: PermissionMap = { ...overrides }
    if (allowed === (base[permission] === true)) delete next[permission]
    else next[permission] = allowed
    onChange(Object.keys(next).length > 0 ? next : null)
  }

  return (
    <div className="space-y-4">
      {OFFERED.map((category) => (
        <div key={category.key} className="rounded-lg border border-border/60 p-3 sm:p-4">
          <p className="mb-3 text-sm font-semibold">{t(`categories.${category.key}`)}</p>
          <div className="space-y-4">
            {category.resources.map(({ resource, permissions }) => (
              <fieldset key={resource} className="space-y-2">
                <legend className="text-xs font-medium uppercase text-muted-foreground">{t(`resources.${resource}`)}</legend>
                <div className="grid grid-cols-2 gap-x-2 lg:grid-cols-3">
                  {permissions.map((permission) => {
                    const checked = (overrides?.[permission] ?? base[permission]) === true
                    const locked = disabled || (!checked && !canGrant(permission))
                    return (
                      <label
                        key={permission}
                        className={cn(
                          'flex min-h-11 items-center gap-2 rounded-md px-2 text-sm sm:min-h-9',
                          locked ? 'opacity-60' : 'cursor-pointer hover:bg-muted/50'
                        )}
                      >
                        <Checkbox
                          checked={checked}
                          disabled={locked}
                          onCheckedChange={(value) => toggle(permission, Boolean(value))}
                        />
                        <span className="min-w-0 break-words">{t(`actions.${permission.split('.')[1]}`)}</span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
