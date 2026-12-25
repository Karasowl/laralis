'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useInvitations } from '@/hooks/use-invitations'
import type { RoleScope } from '@/lib/permissions/types'
import { AccessFields, type Access } from './AccessFields'
import { ClinicPicker } from './ClinicPicker'
import { InviteLink } from './InviteLink'

interface InviteMemberModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  scope: RoleScope
  /** The clinic of the invitation when it is for a clinic. */
  clinicId?: string
  /** The invitation exists. The dialog stays open to share its link. */
  onCreated: () => void
}

const emailSchema = z.string().trim().email()
const newAccess = (scope: RoleScope): Access => ({
  role: scope === 'workspace' ? 'editor' : 'assistant',
  customRoleId: null,
  permissions: null,
})

export function InviteMemberModal({ open, onOpenChange, scope, clinicId, onCreated }: InviteMemberModalProps) {
  const t = useTranslations('team')
  const { createInvitation } = useInvitations({ load: false })
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState(false)
  const [message, setMessage] = useState('')
  const [access, setAccess] = useState<Access>(() => newAccess(scope))
  const [clinicIds, setClinicIds] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [link, setLink] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setEmail('')
    setEmailError(false)
    setMessage('')
    setAccess(newAccess(scope))
    setClinicIds(scope === 'clinic' && clinicId ? [clinicId] : [])
    setLink(null)
  }, [open, scope, clinicId])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!emailSchema.safeParse(email).success) {
      setEmailError(true)
      document.getElementById('invite-email')?.focus()
      return
    }
    setSaving(true)
    const result = await createInvitation({
      email,
      role: access.role,
      scope,
      clinic_ids: clinicIds,
      custom_permissions: access.permissions,
      custom_role_id: access.customRoleId,
      message: message.trim() || undefined,
    })
    setSaving(false)
    if (!result.success) {
      toast.error(result.error)
      return
    }
    setLink(result.data.invite_path)
    onCreated()
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[85dvh] max-w-[95vw] overflow-y-auto p-4 sm:max-w-3xl sm:p-6">
        <DialogHeader>
          <DialogTitle>{t(link ? 'invite.link.title' : 'invite.title')}</DialogTitle>
          <DialogDescription>{t(link ? 'invite.link.description' : 'invite.description')}</DialogDescription>
        </DialogHeader>

        {link ? (
          <>
            <InviteLink path={link} email={email.trim()} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('common.close')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="invite-email">{t('invite.email')}</Label>
              <Input
                id="invite-email"
                type="email"
                inputMode="email"
                autoComplete="off"
                placeholder={t('invite.emailPlaceholder')}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  setEmailError(false)
                }}
                aria-invalid={emailError}
                aria-describedby={emailError ? 'invite-email-error' : undefined}
                className={emailError ? 'border-destructive' : ''}
              />
              {emailError && (
                <p id="invite-email-error" className="text-sm text-destructive">
                  {t('invite.invalidEmail')}
                </p>
              )}
            </div>

            <ClinicPicker
              legend={t(scope === 'clinic' ? 'clinics.assignClinics' : 'allowedClinics.title')}
              hint={scope === 'clinic' ? t('clinics.assignClinicsHint') : undefined}
              value={clinicIds}
              onChange={setClinicIds}
              allowAll={scope === 'workspace'}
            />
            <AccessFields scope={scope} value={access} onChange={setAccess} />

            <div className="space-y-2">
              <Label htmlFor="invite-message">
                {t('invite.message')} <span className="text-xs text-muted-foreground">({t('invite.optional')})</span>
              </Label>
              <Textarea
                id="invite-message"
                placeholder={t('invite.messagePlaceholder')}
                rows={3}
                maxLength={500}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <UserPlus className="mr-2 h-4 w-4" aria-hidden />
                )}
                <span>{t('invite.create')}</span>
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
