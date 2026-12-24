import type { StoredRow } from '@/lib/snapshots'

export type InvitationStatus = 'pending' | 'accepted' | 'rejected' | 'expired'

export function invitationStatus(invitation: StoredRow, now = Date.now()): InvitationStatus {
  if (invitation.accepted_at) return 'accepted'
  if (invitation.rejected_at) return 'rejected'
  return Date.parse(String(invitation.expires_at)) > now ? 'pending' : 'expired'
}
