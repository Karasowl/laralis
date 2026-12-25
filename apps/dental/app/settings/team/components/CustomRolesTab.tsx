'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Edit, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCustomRoles } from '@/hooks/use-custom-roles'
import type { CustomRoleTemplate, Permission, RoleScope } from '@/lib/permissions/types'
import { CustomRoleModal } from './CustomRoleModal'
import { TeamList } from './TeamList'

export function CustomRolesTab({ can }: { can: (permission: Permission) => boolean }) {
  const t = useTranslations('team')
  const [scope, setScope] = useState<RoleScope>('workspace')
  const { roles, loading, failed, refetch, createRole, updateRole, deleteRole } = useCustomRoles(scope)
  const [editing, setEditing] = useState<{ role: CustomRoleTemplate | null } | null>(null)
  const [deleting, setDeleting] = useState<CustomRoleTemplate | null>(null)
  const canEdit = can('team.edit_roles')

  const remove = async () => {
    if (!deleting) return
    const result = await deleteRole(deleting.id)
    if (result.success) toast.success(t('customRoles.deleteSuccess'))
    else toast.error(result.error)
    setDeleting(null)
  }

  return (
    <>
      <TeamList
        header={
          <>
            <div>
              <CardTitle className="text-lg font-medium">{t('customRoles.title')}</CardTitle>
              <p className="text-sm text-muted-foreground">{t('customRoles.subtitle')}</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select value={scope} onValueChange={(value) => setScope(value as RoleScope)}>
                <SelectTrigger className="w-full sm:w-[180px]" aria-label={t('customRoles.scopeLabel')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="workspace">{t('customRoles.scopeWorkspace')}</SelectItem>
                  <SelectItem value="clinic">{t('customRoles.scopeClinic')}</SelectItem>
                </SelectContent>
              </Select>
              {canEdit && (
                <Button onClick={() => setEditing({ role: null })} className="px-4">
                  <Plus className="mr-2 h-4 w-4" aria-hidden />
                  {t('customRoles.createButton')}
                </Button>
              )}
            </div>
          </>
        }
        loading={loading}
        failed={failed}
        onRetry={refetch}
        isEmpty={roles.length === 0}
        empty={<p>{t('customRoles.empty')}</p>}
      >
        <ul className="space-y-3">
          {roles.map((role) => (
            <li key={role.id} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 break-words font-medium">{role.name}</p>
                  <Badge variant="outline">{t(`customRoles.scope.${role.scope}`)}</Badge>
                  {role.base_role && <Badge variant="secondary">{t(`roles.${role.base_role}`)}</Badge>}
                </div>
                {role.description && <p className="break-words text-sm text-muted-foreground">{role.description}</p>}
              </div>
              {canEdit && (
                <div className="flex shrink-0 gap-2">
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setEditing({ role })}
                    aria-label={t('customRoles.editNamed', { name: role.name })}
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="destructive"
                    size="icon"
                    onClick={() => setDeleting(role)}
                    aria-label={t('customRoles.deleteNamed', { name: role.name })}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </TeamList>

      {editing && (
        <CustomRoleModal
          key={editing.role?.id ?? 'new'}
          role={editing.role}
          defaultScope={scope}
          onSave={async (values, newScope) => {
            const result = editing.role
              ? await updateRole(editing.role.id, values)
              : await createRole({ ...values, scope: newScope })
            // The list shows one scope at a time: go to the one of the new role.
            if (result.success && newScope !== scope) setScope(newScope)
            return result
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <DangerConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title={t('customRoles.deleteTitle')}
          confirmText={t('customRoles.deleteConfirm')}
          onConfirm={remove}
        >
          <p>{t('customRoles.deleteDescription', { name: deleting.name })}</p>
        </DangerConfirmDialog>
      )}
    </>
  )
}
