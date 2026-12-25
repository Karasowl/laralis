'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Building2, Stethoscope, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CardTitle } from '@/components/ui/card'
import { useWorkspace } from '@/contexts/workspace-context'
import { useClinicMembers, type ClinicMemberChanges } from '@/hooks/use-clinic-members'
import { useCurrentClinic } from '@/hooks/use-current-clinic'
import type { ClinicMember, ClinicRole, Permission } from '@/lib/permissions/types'
import { AddClinicMemberModal } from './AddClinicMemberModal'
import { EditMemberModal } from './EditMemberModal'
import { InviteMemberModal } from './InviteMemberModal'
import { MemberRow, memberName } from './MemberRow'
import { TeamList } from './TeamList'

const BADGES: Partial<Record<ClinicRole, 'default' | 'secondary'>> = { admin: 'default', doctor: 'secondary' }

export function ClinicMembersTab({ can }: { can: (permission: Permission) => boolean }) {
  const t = useTranslations('team')
  const { user } = useWorkspace()
  const { currentClinic: clinic } = useCurrentClinic()
  const { members, loading, failed, refetch, addMember, updateMember, removeMember } = useClinicMembers(clinic?.id)
  const [adding, setAdding] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [editing, setEditing] = useState<ClinicMember | null>(null)
  const [removing, setRemoving] = useState<ClinicMember | null>(null)

  const remove = async () => {
    if (!removing) return
    const result = await removeMember(removing.id)
    if (result.success) toast.success(t('members.removeSuccess'))
    else toast.error(result.error)
    setRemoving(null)
  }

  return (
    <>
      <TeamList
        header={
          <>
            <div className="min-w-0 space-y-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <CardTitle className="text-lg font-medium">{t('clinics.title')}</CardTitle>
                {clinic && (
                  <Badge variant="outline" className="min-w-0 gap-1">
                    <Building2 className="h-3 w-3 shrink-0" aria-hidden />
                    <span className="break-words">{clinic.name}</span>
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">{t('clinics.roleHint')}</p>
            </div>
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
              {can('team.edit_roles') && (
                <Button variant="outline" onClick={() => setAdding(true)} disabled={!clinic} className="px-4">
                  <Users className="mr-2 h-4 w-4" aria-hidden />
                  {t('clinics.addMember')}
                </Button>
              )}
              {can('team.invite') && (
                <Button onClick={() => setInviting(true)} disabled={!clinic} className="px-4">
                  <UserPlus className="mr-2 h-4 w-4" aria-hidden />
                  {t('invite.button')}
                </Button>
              )}
            </div>
          </>
        }
        loading={loading}
        failed={failed}
        onRetry={refetch}
        isEmpty={members.length === 0}
        empty={
          <>
            <Building2 className="mx-auto mb-4 h-12 w-12 opacity-50" aria-hidden />
            <p>{t('clinics.noMembers')}</p>
          </>
        }
      >
        <ul className="space-y-1">
          {members.map((member) => {
            const manageable = member.workspace_role !== 'owner' && member.user_id !== user?.id
            return (
              <MemberRow
                key={member.id}
                member={member}
                badge={
                  <Badge variant={BADGES[member.role] ?? 'outline'}>
                    {member.role === 'doctor' && <Stethoscope className="mr-1 h-3 w-3" aria-hidden />}
                    <span>{t(`roles.${member.role}`)}</span>
                  </Badge>
                }
                onEdit={manageable && can('team.edit_roles') ? () => setEditing(member) : undefined}
                onRemove={manageable && can('team.remove') ? () => setRemoving(member) : undefined}
                removeLabel={t('actions.removeFromClinic')}
              >
                <p className="text-xs text-muted-foreground">
                  {[
                    member.workspace_role && t('clinics.workspaceRole', { role: t(`roles.${member.workspace_role}`) }),
                    member.assigned_chair && t('clinics.chair', { chair: member.assigned_chair }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </MemberRow>
            )
          })}
        </ul>
      </TeamList>

      <InviteMemberModal
        open={inviting}
        onOpenChange={setInviting}
        scope="clinic"
        clinicId={clinic?.id}
        onCreated={refetch}
      />
      {adding && (
        <AddClinicMemberModal existingMembers={members} onAdd={addMember} onClose={() => setAdding(false)} />
      )}
      {editing && (
        <EditMemberModal
          key={editing.id}
          member={editing}
          onSave={(changes) => updateMember(editing.id, changes as ClinicMemberChanges)}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <DangerConfirmDialog
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          title={t('actions.confirmRemoveFromClinic', { name: memberName(removing) })}
          confirmText={t('actions.removeFromClinic')}
          onConfirm={remove}
        >
          <p>
            {t('actions.confirmRemoveFromClinicDescription', { name: memberName(removing), clinic: clinic?.name ?? '' })}
          </p>
        </DangerConfirmDialog>
      )}
    </>
  )
}
