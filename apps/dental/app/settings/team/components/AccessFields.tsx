'use client'

import { useId } from 'react'
import { useTranslations } from 'next-intl'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCustomRoles } from '@/hooks/use-custom-roles'
import { usePermissions } from '@/hooks/use-permissions'
import {
  CLINIC_ROLES,
  WORKSPACE_ROLES,
  type ClinicRole,
  type PermissionMap,
  type Role,
  type RoleScope,
  type WorkspaceRole,
} from '@/lib/permissions/types'
import { PermissionMatrix } from './PermissionMatrix'

export interface Access {
  role: Role
  customRoleId: string | null
  permissions: PermissionMap | null
}

/** Roles that can be given in each scope. The owner is never one of them. */
export const ROLES: Record<RoleScope, Role[]> = {
  workspace: (Object.keys(WORKSPACE_ROLES) as WorkspaceRole[]).filter((role) => role !== 'owner' && role !== 'super_admin'),
  clinic: Object.keys(CLINIC_ROLES) as ClinicRole[],
}

interface AccessFieldsProps {
  scope: RoleScope
  value: Access
  onChange: (value: Access) => void
  /** Somebody with a role above the clinic: what is chosen here changes nothing. */
  overriddenBy?: WorkspaceRole | null
}

/** Role, custom role and permissions of a person. */
export function AccessFields({ scope, value, onChange, overriddenBy }: AccessFieldsProps) {
  const t = useTranslations('team')
  const id = useId()
  const { roles: customRoles } = useCustomRoles(scope)
  const { can, loading } = usePermissions()
  const customRole = customRoles.find((role) => role.id === value.customRoleId)
  const disabled = Boolean(overriddenBy)

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${id}-role`}>{t('invite.role')}</Label>
          <Select
            value={value.role}
            // A custom role replaces the role completely, so choosing one leaves the other.
            onValueChange={(role) => onChange({ ...value, role: role as Role, customRoleId: null })}
            disabled={disabled}
          >
            <SelectTrigger id={`${id}-role`}>
              <SelectValue placeholder={t('invite.selectRole')}>{t(`roles.${value.role}`)}</SelectValue>
            </SelectTrigger>
            <SelectContent className="max-w-md">
              {ROLES[scope].map((role) => (
                <SelectItem key={role} value={role}>
                  <div className="flex flex-col">
                    <span>{t(`roles.${role}`)}</span>
                    <span className="text-xs text-muted-foreground">{t(`roleHints.${scope}.${role}`)}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${id}-custom`}>{t('customRoles.customRole')}</Label>
          <Select
            value={value.customRoleId ?? 'none'}
            onValueChange={(next) => {
              const chosen = customRoles.find((role) => role.id === next)
              onChange({ ...value, customRoleId: chosen?.id ?? null, role: chosen?.base_role ?? value.role })
            }}
            disabled={disabled}
          >
            <SelectTrigger id={`${id}-custom`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t('customRoles.none')}</SelectItem>
              {customRoles.map((role) => (
                <SelectItem key={role.id} value={role.id}>
                  {role.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t('permissions.customize')}</legend>
        <p className="text-xs text-muted-foreground">
          {overriddenBy
            ? t('permissions.workspaceOverrideHint', { role: t(`roles.${overriddenBy}`) })
            : t('permissions.customizeHint')}
        </p>
        <PermissionMatrix
          baseRole={overriddenBy ?? customRole?.base_role ?? (customRole ? null : value.role)}
          scope={overriddenBy ? 'workspace' : scope}
          inherited={customRole?.permissions}
          overrides={value.permissions}
          onChange={(permissions) => onChange({ ...value, permissions })}
          disabled={disabled}
          canGrant={(permission) => loading || can(permission)}
        />
      </fieldset>
    </>
  )
}
