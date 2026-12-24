import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { InvitePageClient } from './InvitePageClient'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const LINK = '/api/invitations/accept/token-1'
const invitation = {
  id: 'invitation-1',
  email: 'ana@clinica.test',
  role: 'receptionist',
  message: null,
  expires_at: new Date(Date.now() + 3 * 86400000).toISOString(),
  workspace: { id: 'workspace-1', name: 'Clínica Ñandú' },
  clinic: null,
  inviter: { full_name: 'Luz Prado', email: 'luz@clinica.test' },
}

type Answers = Record<string, [number, unknown] | 'offline'>
const signedIn: Answers = { 'GET /api/auth/me': [200, { user: { id: 'user-1' } }] }

function serverAnswers(answers: Answers) {
  const all = { ...signedIn, ...answers }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const answer = all[`${init?.method ?? 'GET'} ${url}`]
    if (!answer || answer === 'offline') throw new TypeError('Failed to fetch')
    return new Response(JSON.stringify(answer[1]), { status: answer[0] })
  }))
}

describe('InvitePageClient', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.unstubAllGlobals())

  it('shows who invites, to what and as what', async () => {
    serverAnswers({ [`GET ${LINK}`]: [200, { invitation }] })
    render(<InvitePageClient token="token-1" />)

    expect(await screen.findByText('Clínica Ñandú')).toBeTruthy()
    expect(screen.getByText('Luz Prado')).toBeTruthy()
    expect(screen.getByText('roles.receptionist')).toBeTruthy()
  })

  it.each([
    ['expired', 'expired.title'],
    ['accepted', 'alreadyAccepted.title'],
    ['rejected', 'alreadyRejected.title'],
  ])('does not offer to accept an invitation that is %s', async (status, title) => {
    serverAnswers({ [`GET ${LINK}`]: [400, { error: 'no', status }] })
    render(<InvitePageClient token="token-1" />)

    expect(await screen.findByText(title)).toBeTruthy()
    expect(screen.queryByText('accept')).toBeNull()
  })

  it('lets the person try again when the connection failed, instead of calling the link invalid', async () => {
    serverAnswers({ [`GET ${LINK}`]: 'offline' })
    render(<InvitePageClient token="token-1" />)

    const retry = await screen.findByRole('button', { name: 'retry' })
    expect(screen.queryByText('invalid.title')).toBeNull()

    serverAnswers({ [`GET ${LINK}`]: [200, { invitation }] })
    fireEvent.click(retry)
    expect(await screen.findByText('Clínica Ñandú')).toBeTruthy()
  })

  it('says which email the invitation is for when another account tries to accept it', async () => {
    serverAnswers({
      [`GET ${LINK}`]: [200, { invitation }],
      [`POST ${LINK}`]: [403, { error: 'Email mismatch.', expected_email: 'ana@clinica.test' }],
    })
    render(<InvitePageClient token="token-1" />)

    fireEvent.click(await screen.findByRole('button', { name: 'accept' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('otherEmail'))
  })
})
