'use client'

import { useCallback, useEffect, useState } from 'react'

export interface Invitation {
  email: string
  role: string
  message: string | null
  expires_at: string
  workspace: { id: string; name: string }
  clinic: { id: string; name: string } | null
  inviter: { full_name: string | null; email: string }
}

/** Why there is nothing to accept. */
export type InviteProblem = 'expired' | 'accepted' | 'rejected' | 'invalid' | 'notLoaded'

export type InviteAnswer =
  | { ok: true }
  | { ok: false; reason: 'session' | 'otherEmail' | 'changed' | 'failed'; email?: string }

const CLOSED: InviteProblem[] = ['expired', 'accepted', 'rejected']

const readBody = (response: Response) => response.json().catch(() => null)

/** Reads the invitation of a link and sends the answer of the person. */
export function useInvite(token: string) {
  const link = encodeURIComponent(token)
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [problem, setProblem] = useState<InviteProblem | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    let found: Invitation | null = null
    let reason: InviteProblem = 'notLoaded'
    try {
      const response = await fetch(`/api/invitations/accept/${link}`, { cache: 'no-store' })
      const body = await readBody(response)
      if (response.ok) found = body?.invitation ?? null
      else reason = CLOSED.find((status) => status === body?.status) ?? (response.status === 404 ? 'invalid' : 'notLoaded')
    } catch {
      // Without connection it is not known if the link is good
    }
    setInvitation(found)
    setProblem(found ? null : reason)
    setLoading(false)
  }, [link])

  useEffect(() => {
    void load()
  }, [load])

  const answer = useCallback(async (kind: 'accept' | 'reject'): Promise<InviteAnswer> => {
    try {
      const response = await fetch(`/api/invitations/${kind}/${link}`, { method: 'POST' })
      if (response.ok) return { ok: true }
      if (response.status === 401) return { ok: false, reason: 'session' }
      if (response.status === 400 || response.status === 404) return { ok: false, reason: 'changed' }
      const body = await readBody(response)
      return body?.expected_email
        ? { ok: false, reason: 'otherEmail', email: body.expected_email }
        : { ok: false, reason: 'failed' }
    } catch {
      return { ok: false, reason: 'failed' }
    }
  }, [link])

  return { invitation, problem, loading, reload: load, answer }
}
