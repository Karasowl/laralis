/**
 * Keeps dev:cloud from writing to real patients. Every email, SMS and WhatsApp message goes
 * out only if all its recipients are in LARALIS_REAL_RECIPIENTS. Without that list, none does.
 *
 * The clinics of dev:cloud hold a marker instead of their credentials. The guard puts the real
 * ones in a message only after approving it, so a process without the guard cannot send.
 *
 * dev:cloud preloads this file in Next.js (node --import). It also runs it as a small relay
 * for Convex, which sends the sign-up and password reset codes from its own process.
 */
import fs from 'node:fs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'

export const RELAY_PORT = 3212

const parseEmails = (body) => [JSON.parse(body)].flat().flatMap(({ to, cc, bcc }) => [to, cc, bcc].flat())
const RECIPIENTS_BY_HOST = {
  'api.resend.com': parseEmails,
  'api.twilio.com': (body) => new URLSearchParams(body).getAll('To'),
  'waba.360dialog.io': (body) => [JSON.parse(body).to],
}

function normalize(recipient) {
  const value = String(recipient).trim().toLowerCase()
  if (value.includes('@')) return value.replace(/^[^<>,]*<([^<>,]+)>$/, '$1')
  // Mexican mobiles appear both as 52 and as 521.
  return value.replace(/\D/g, '').replace(/^521(\d{10})$/, '52$1')
}

function withRealCredentials(request, senders) {
  const url = new URL(request.url)
  const headers = new Headers(request.headers)
  const [, , , account] = url.pathname.split('/')
  const twilio = senders[account]
  const dialog360 = senders[headers.get('D360-API-KEY')]
  if (twilio) {
    url.pathname = url.pathname.replace(account, twilio.twilio_account_sid)
    headers.set('Authorization', `Basic ${btoa(`${twilio.twilio_account_sid}:${twilio.twilio_auth_token}`)}`)
  }
  if (dialog360) headers.set('D360-API-KEY', dialog360.dialog360_api_key)
  return new Request(url, { method: request.method, headers, body: request.body, duplex: 'half' })
}

export function guardFetch(realFetch, allowedList = '', senders = {}) {
  const allowed = new Set(allowedList.split(',').map(normalize).filter(Boolean))

  return async function guardedFetch(input, init) {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost')
    const parseRecipients = RECIPIENTS_BY_HOST[url.hostname]
    if (!parseRecipients) return realFetch(input, init)

    const request = new Request(input, init)
    if (request.method === 'GET') return realFetch(request)

    let recipients = []
    try {
      recipients = parseRecipients(await request.clone().text()).filter(Boolean).map(normalize)
    } catch {
      // Unknown format: blocked below.
    }
    if (recipients.length > 0 && recipients.every((recipient) => allowed.has(recipient))) {
      return realFetch(withRealCredentials(request, senders))
    }

    const message = 'dev:cloud blocked this message: its recipient is not in LARALIS_REAL_RECIPIENTS'
    console.warn(`[message-guard] ${message}`)
    return Response.json({ name: 'validation_error', message }, { status: 403 })
  }
}

const sendersPath = process.env.DEV_CLOUD_SENDERS
const senders = sendersPath && fs.existsSync(sendersPath) ? JSON.parse(fs.readFileSync(sendersPath, 'utf8')) : {}
const guardedFetch = guardFetch(globalThis.fetch, process.env.LARALIS_REAL_RECIPIENTS, senders)
globalThis.fetch = guardedFetch

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  http
    .createServer(async (req, res) => {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const response = await guardedFetch(`https://api.resend.com${req.url}`, {
        method: req.method,
        headers: { authorization: req.headers.authorization ?? '', 'content-type': 'application/json' },
        body: Buffer.concat(chunks).toString(),
      }).catch((error) => Response.json({ name: 'application_error', message: error.message }, { status: 502 }))
      res.writeHead(response.status, { 'content-type': 'application/json' })
      res.end(await response.text())
    })
    .listen(RELAY_PORT, '127.0.0.1')
}
