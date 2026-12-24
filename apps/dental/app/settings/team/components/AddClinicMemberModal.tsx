'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { ClinicMemberChanges } from '@/hooks/use-clinic-members'
import type { TeamResult } from '@/hooks/use-team-resource'
import { useWorkspaceMembers } from '@/hooks/use-workspace-members'
import type { ClinicMember, ClinicRole } from '@/lib/permissions/types'
import { AccessFields, type Access } from './AccessFields'
import { memberName } from './MemberRow'

interface AddClinicMemberModalProps {
  existingMembers: ClinicMember[]
  onAdd: (member: ClinicMemberChanges & { user_id: string; role: ClinicRole }) => Promise<TeamResult>
  onClose: () => void
}

/** Gives a role in the clinic to somebody who is already in the workspace. */
export function AddClinicMemberModal({ existingMembers, onAdd, onClose }: AddClinicMemberModalProps) {
  const t = useTranslations('team')
  const { members, loading } = useWorkspaceMembers()
  const [chosenId, setChosenId] = useState('')
  const [access, setAccess] = useState<Access>({ role: 'assistant', customRoleId: null, permissions: null })
  const [saving, setSaving] = useState(false)

  const available = members.filter((member) => !existingMembers.some((existing) => existing.user_id === member.user_id))
  const userId = chosenId || available[0]?.user_id || ''

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    const result = await onAdd({
      user_id: userId,
      role: access.role as ClinicRole,
      custom_permissions: access.permissions,
      custom_role_id: access.customRoleId,
    })
    setSaving(false)
    if (!result.success) {
      toast.error(result.error)
      return
    }
    toast.success(t('clinics.addSuccess'))
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[85dvh] max-w-[95vw] overflow-y-auto p-4 sm:max-w-3xl sm:p-6">
        <DialogHeader>
          <DialogTitle>{t('clinics.addMemberTitle')}</DialogTitle>
          <DialogDescription>{t('clinics.addMemberDescription')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {available.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              {t(loading ? 'clinics.loadingMembers' : 'clinics.noAvailableMembers')}
            </p>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="add-member">{t('clinics.selectMember')}</Label>
                <Select value={userId} onValueChange={setChosenId}>
                  <SelectTrigger id="add-member">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {available.map((member) => (
                      <SelectItem key={member.user_id} value={member.user_id}>
                        {memberName(member)} ({member.email})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <AccessFields scope="clinic" value={access} onChange={setAccess} />
            </>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={saving || !userId}>
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <UserPlus className="mr-2 h-4 w-4" aria-hidden />
              )}
              <span>{t('clinics.addMember')}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
