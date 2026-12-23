// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { guardFetch } from './message-guard.mjs'

const TWILIO = 'https://api.twilio.com/2010-04-01/Accounts/AC0/Messages.json'
const WHATSAPP = 'https://waba.360dialog.io/v1/messages'
const RESEND = 'https://api.resend.com/emails'
const ALLOWED = 'owner@example.com, +52 55 0000 0001'

async function send(url, body, allowed = ALLOWED) {
  const provider = vi.fn(async () => Response.json({ id: 'sent' }))
  const response = await guardFetch(provider, allowed)(url, { method: 'POST', body })
  return { status: response.status, reachedProvider: provider.mock.calls.length > 0 }
}
const sent = { status: 200, reachedProvider: true }
const blocked = { status: 403, reachedProvider: false }

describe('message guard', () => {
  it('sends only to the allowed recipients', async () => {
    expect(await send(TWILIO, new URLSearchParams({ To: 'whatsapp:+5215500000001' }))).toEqual(sent)
    expect(await send(TWILIO, new URLSearchParams({ To: '+525500000002' }))).toEqual(blocked)
    expect(await send(WHATSAPP, JSON.stringify({ to: '525500000001' }))).toEqual(sent)
    expect(await send(WHATSAPP, JSON.stringify({ to: '525500000002' }))).toEqual(blocked)
    expect(await send(RESEND, JSON.stringify({ to: ['Owner <owner@example.com>'] }))).toEqual(sent)
    expect(await send(RESEND, JSON.stringify({ to: ['patient@example.com'] }))).toEqual(blocked)
  })

  it('blocks a message when only some recipients are allowed', async () => {
    expect(await send(RESEND, JSON.stringify({ to: 'owner@example.com', bcc: 'patient@example.com' }))).toEqual(blocked)
    const batch = [{ to: 'owner@example.com' }, { to: 'patient@example.com' }]
    expect(await send(`${RESEND}/batch`, JSON.stringify(batch))).toEqual(blocked)
  })

  it('blocks everything without a list or when it cannot read the recipient', async () => {
    expect(await send(RESEND, JSON.stringify({ to: 'owner@example.com' }), '')).toEqual(blocked)
    expect(await send(RESEND, 'not json')).toEqual(blocked)
    expect(await send(TWILIO, new URLSearchParams({ Body: 'hi' }))).toEqual(blocked)
  })

  it('blocks several recipients written as one', async () => {
    expect(await send(RESEND, JSON.stringify({ to: 'patient@example.com, Owner <owner@example.com>' }))).toEqual(blocked)
  })

  it('puts the real credentials only in an approved message', async () => {
    const provider = vi.fn(async () => Response.json({}))
    const senders = { marker: { twilio_account_sid: 'AC1', twilio_auth_token: 'token', dialog360_api_key: 'key' } }
    const guarded = guardFetch(provider, ALLOWED, senders)
    const twilioUrl = TWILIO.replace('AC0', 'marker')

    await guarded(twilioUrl, { method: 'POST', body: new URLSearchParams({ To: '+525500000002' }) })
    expect(provider).not.toHaveBeenCalled()

    await guarded(twilioUrl, { method: 'POST', body: new URLSearchParams({ To: '+525500000001' }) })
    const twilioRequest = provider.mock.calls[0][0]
    expect(twilioRequest.url).toBe(TWILIO.replace('AC0', 'AC1'))
    expect(twilioRequest.headers.get('Authorization')).toBe(`Basic ${btoa('AC1:token')}`)
    expect(await twilioRequest.text()).toBe('To=%2B525500000001')

    const init = { method: 'POST', headers: { 'D360-API-KEY': 'marker' }, body: JSON.stringify({ to: '525500000001' }) }
    await guarded(WHATSAPP, init)
    expect(provider.mock.calls[1][0].headers.get('D360-API-KEY')).toBe('key')
  })

  it('reads the recipient from a Request too', async () => {
    const provider = vi.fn(async () => Response.json({}))
    const request = new Request(RESEND, { method: 'POST', body: JSON.stringify({ to: 'patient@example.com' }) })
    expect((await guardFetch(provider, ALLOWED)(request)).status).toBe(403)
    expect(provider).not.toHaveBeenCalled()
  })

  it('leaves other requests alone', async () => {
    expect(await send('https://openrouter.ai/api/v1/chat/completions', '{}')).toEqual(sent)
  })
})
