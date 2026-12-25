'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Crown, Shield, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CardTitle } from '@/components/ui/card'
import { useWorkspace } from '@/contexts/workspace-context'
import { useWorkspaceMembers, type WorkspaceMemberChanges } from '@/hooks/use-workspace-members'
import type { Permission, WorkspaceMember, WorkspaceRole } from '@/lib/permissions/types'
import { EditMemberModal } from './EditMemberModal'
import { InviteMemberModal } from './InviteMemberModal'
import { MemberRow, memberName } from './MemberRow'
import { TeamList } from './TeamList'

const BADGES: Partial<Record<WorkspaceRole, 'default' | 'destructive' | 'secondary'>> = {
  owner: 'default',
  super_admin: 'destructive',
  admin: 'secondary',
}

export function WorkspaceMembersTab({ can }: { can: (permission: Permission) => boolean }) {
  const t = useTranslations('team')
  const { user, clinics } = useWorkspace()
  const { members, loading, failed, refetch, updateMember, removeMember } = useWorkspaceMembers()
  const [inviting, setInviting] = useState(false)
  const [editing, setEditing] = useState<WorkspaceMember | null>(null)
  const [removing, setRemoving] = useState<WorkspaceMember | null>(null)

  const remove = async () => {
    if (!removing) return
    const result = await removeMember(removing.id)
    if (result.success) toast.success(t('members.removeSuccess'))
    else toast.error(result.error)
    setRemoving(null)
  }

  const clinicNames = (member: WorkspaceMember) =>
    member.allowed_clinics.map((id) => clinics.find((clinic) => clinic.id === id)?.name).filter(Boolean).join(', ')

  return (
    <>
      <TeamList
        header={
          <>
            <CardTitle className="text-lg font-medium">{t('workspace.title')}</CardTitle>
            {can('team.invite') && (
              <Button onClick={() => setInviting(true)} className="px-4">
                <UserPlus className="mr-2 h-4 w-4" aria-hidden />
                {t('invite.button')}
              </Button>
            )}
          </>
        }
        loading={loading}
        failed={failed}
        onRetry={refetch}
        isEmpty={members.length === 0}
        empty={
          <>
            <Shield className="mx-auto mb-4 h-12 w-12 opacity-50" aria-hidden />
            <p>{t('workspace.noMembers')}</p>
          </>
        }
      >
        <ul className="space-y-1">
          {members.map((member) => {
            const manageable = member.role !== 'owner' && member.user_id !== user?.id
            const limitedTo = clinicNames(member)
            return (
              <MemberRow
                key={member.id}
                member={member}
                badge={
                  <Badge variant={BADGES[member.role] ?? 'outline'}>
                    {member.role === 'owner' && <Crown className="mr-1 h-3 w-3" aria-hidden />}
                    <span>{t(`roles.${member.role}`)}</span>
                  </Badge>
                }
                onEdit={manageable && can('team.edit_roles') ? () => setEditing(member) : undefined}
                onRemove={manageable && can('team.remove') ? () => setRemoving(member) : undefined}
                removeLabel={t('actions.removeAccess')}
              >
                {limitedTo && member.role !== 'owner' && (
                  <p className="break-words text-xs text-muted-foreground">{t('workspace.onlyClinics', { clinics: limitedTo })}</p>
                )}
              </MemberRow>
            )
          })}
        </ul>
      </TeamList>

      <InviteMemberModal open={inviting} onOpenChange={setInviting} scope="workspace" onCreated={refetch} />
      {editing && (
        <EditMemberModal
          key={editing.id}
          member={editing}
          onSave={(changes) => updateMember(editing.id, changes as WorkspaceMemberChanges)}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <DangerConfirmDialog
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          title={t('actions.confirmRemove', { name: memberName(removing) })}
          confirmText={t('actions.removeAccess')}
          onConfirm={remove}
        >
          <p>{t('actions.confirmRemoveDescription', { name: memberName(removing) })}</p>
        </DangerConfirmDialog>
      )}
    </>
  )
}
