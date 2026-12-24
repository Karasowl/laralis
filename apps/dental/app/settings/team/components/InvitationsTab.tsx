'use client'

import { useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { enUS, es } from 'date-fns/locale'
import { useLocale, useTranslations } from 'next-intl'
import { CheckCircle, Clock, Link2, Mail, MoreHorizontal, Trash2, UserPlus, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useInvitations, type TeamInvitation } from '@/hooks/use-invitations'
import type { Permission } from '@/lib/permissions/types'
import { InviteLink } from './InviteLink'
import { InviteMemberModal } from './InviteMemberModal'
import { TeamList } from './TeamList'

const STATUS = {
  pending: { variant: 'outline', icon: Clock, className: '' },
  accepted: { variant: 'default', icon: CheckCircle, className: 'bg-green-700 text-white hover:bg-green-700' },
  rejected: { variant: 'secondary', icon: XCircle, className: '' },
  expired: { variant: 'destructive', icon: Clock, className: '' },
} as const

export function InvitationsTab({ can }: { can: (permission: Permission) => boolean }) {
  const t = useTranslations('team')
  const dateLocale = useLocale() === 'es' ? es : enUS
  const { invitations, loading, failed, refetch, renewInvitation, cancelInvitation } = useInvitations()
  const [inviting, setInviting] = useState(false)
  const [renewing, setRenewing] = useState<string | null>(null)
  const [link, setLink] = useState<{ path: string; email: string } | null>(null)
  const [cancelling, setCancelling] = useState<TeamInvitation | null>(null)
  const pending = invitations.filter((invitation) => invitation.status === 'pending').length

  const renew = async (invitation: TeamInvitation) => {
    setRenewing(invitation.id)
    const result = await renewInvitation(invitation.id)
    setRenewing(null)
    if (result.success) setLink({ path: result.data.invite_path, email: invitation.email })
    else toast.error(result.error)
  }

  const cancel = async () => {
    if (!cancelling) return
    const result = await cancelInvitation(cancelling.id)
    if (result.success) toast.success(t('invite.cancelSuccess'))
    else toast.error(result.error)
    setCancelling(null)
  }

  return (
    <>
      <TeamList
        header={
          <>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-lg font-medium">{t('invitations.title')}</CardTitle>
              {pending > 0 && <Badge variant="secondary">{t('invitations.pendingCount', { count: pending })}</Badge>}
            </div>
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
        isEmpty={invitations.length === 0}
        empty={
          <>
            <Mail className="mx-auto mb-4 h-12 w-12 opacity-50" aria-hidden />
            <p>{t('invitations.noInvitations')}</p>
            <p className="mt-2 text-sm">{t('invitations.noInvitationsHint')}</p>
          </>
        }
      >
        <ul className="space-y-1">
          {invitations.map((invitation) => {
            const { variant, icon: Icon, className } = STATUS[invitation.status]
            const isOpen = invitation.status === 'pending' || invitation.status === 'expired'
            const inviter = invitation.inviter?.full_name || invitation.inviter?.email
            return (
              <li key={invitation.id} className="flex items-start gap-3 rounded-lg p-3 transition-colors hover:bg-muted/50 sm:items-center">
                <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted sm:flex">
                  <Mail className="h-5 w-5 text-muted-foreground" aria-hidden />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="break-all font-medium">{invitation.email}</p>
                    <p className="text-sm text-muted-foreground">
                      {[
                        t(`roles.${invitation.role}`),
                        inviter && t('invitations.sentBy', { name: inviter }),
                        formatDistanceToNow(new Date(invitation.created_at), { addSuffix: true, locale: dateLocale }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <Badge variant={variant} className={`w-fit shrink-0 gap-1 ${className}`}>
                    <Icon className="h-3 w-3" aria-hidden />
                    {t(`invite.status.${invitation.status}`)}
                  </Badge>
                </div>
                {isOpen && can('team.invite') && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="shrink-0"
                        disabled={renewing === invitation.id}
                        aria-label={t('actions.optionsFor', { name: invitation.email })}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => renew(invitation)} className="min-h-11">
                        <Link2 className="mr-2 h-4 w-4" />
                        {t('invite.renew')}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setCancelling(invitation)} className="min-h-11 text-destructive">
                        <Trash2 className="mr-2 h-4 w-4" />
                        {t('invite.cancel')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            )
          })}
        </ul>
      </TeamList>

      <InviteMemberModal open={inviting} onOpenChange={setInviting} scope="workspace" onCreated={refetch} />
      <Dialog open={link !== null} onOpenChange={(open) => !open && setLink(null)}>
        <DialogContent className="max-w-[95vw] p-4 sm:max-w-lg sm:p-6">
          <DialogHeader>
            <DialogTitle>{t('invite.link.renewedTitle')}</DialogTitle>
            <DialogDescription>{t('invite.link.renewedDescription')}</DialogDescription>
          </DialogHeader>
          {link && <InviteLink {...link} />}
        </DialogContent>
      </Dialog>
      {cancelling && (
        <DangerConfirmDialog
          open
          onOpenChange={(open) => !open && setCancelling(null)}
          title={t('invite.confirmCancel')}
          confirmText={t('invite.cancel')}
          onConfirm={cancel}
        >
          <p>{t('invite.confirmCancelDescription', { email: cancelling.email })}</p>
        </DangerConfirmDialog>
      )}
    </>
  )
}
