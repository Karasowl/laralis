'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { TeamResult } from '@/hooks/use-team-resource'
import type { ClinicMember, PermissionMap, Role, WorkspaceMember, WorkspaceRole } from '@/lib/permissions/types'
import { AccessFields, ROLES, type Access } from './AccessFields'
import { ClinicPicker } from './ClinicPicker'
import { memberName } from './MemberRow'

export interface MemberChanges {
  role: Role
  custom_role_id: string | null
  custom_permissions: PermissionMap | null
  allowed_clinics?: string[]
}

interface EditMemberModalProps {
  member: WorkspaceMember | ClinicMember
  onSave: (changes: MemberChanges) => Promise<TeamResult>
  onClose: () => void
}

/** Changes what a member can do. Mount it with a key, so each member starts with their own data. */
export function EditMemberModal({ member, onSave, onClose }: EditMemberModalProps) {
  const t = useTranslations('team')
  const scope = 'allowed_clinics' in member ? 'workspace' : 'clinic'
  const [access, setAccess] = useState<Access>({
    role: member.role,
    customRoleId: member.custom_role_id,
    permissions: member.custom_permissions,
  })
  const [clinicIds, setClinicIds] = useState('allowed_clinics' in member ? member.allowed_clinics : [])
  const [saving, setSaving] = useState(false)
  const workspaceRole = 'workspace_role' in member ? member.workspace_role : null
  const overriddenBy: WorkspaceRole | null =
    workspaceRole === 'owner' || workspaceRole === 'super_admin' ? workspaceRole : null

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    const result = await onSave({
      role: access.role,
      custom_role_id: access.customRoleId,
      custom_permissions: access.permissions,
      ...(scope === 'workspace' ? { allowed_clinics: clinicIds } : {}),
    })
    setSaving(false)
    if (!result.success) {
      toast.error(result.error)
      return
    }
    toast.success(t('members.updateSuccess'))
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[85dvh] max-w-[95vw] overflow-y-auto p-4 sm:max-w-3xl sm:p-6">
        <DialogHeader>
          <DialogTitle>{t('members.editTitle')}</DialogTitle>
          <DialogDescription className="break-words">
            {t('members.editDescription', { name: memberName(member) })}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {scope === 'workspace' && (
            <ClinicPicker legend={t('allowedClinics.title')} value={clinicIds} onChange={setClinicIds} allowAll />
          )}
          <AccessFields scope={scope} value={access} onChange={setAccess} overriddenBy={overriddenBy} />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              {t('common.cancel')}
            </Button>
            {/* Old invitations could store a workspace role in a clinic: a real one has to be chosen. */}
            <Button type="submit" disabled={saving || Boolean(overriddenBy) || !ROLES[scope].includes(access.role)}>
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Save className="mr-2 h-4 w-4" aria-hidden />
              )}
              <span>{t('common.save')}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
