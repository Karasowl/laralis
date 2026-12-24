/**
 * The notification settings of a clinic, which live in one JSON column shared by e-mail, SMS,
 * WhatsApp and push. Pure functions.
 */
type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Keys of the SMS and WhatsApp accounts. The screen may replace them, never read them. */
const SECRETS = [
  ['whatsapp', 'twilio_auth_token'],
  ['whatsapp', 'dialog360_api_key'],
  ['sms', 'twilio_auth_token'],
] as const
const SECRET_NAMES = new Set<string>(SECRETS.map(([, name]) => name))

/** What the screen receives. Without stored settings nothing is sent, so nothing looks turned on. */
export function visibleSettings(stored: unknown) {
  const settings: Json = isObject(stored) ? stored : {}
  const isNew = Object.keys(settings).length === 0
  const channel = (name: 'whatsapp' | 'sms') => {
    const value = settings[name]
    if (!isObject(value)) return undefined
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, SECRET_NAMES.has(key) ? '' : item]))
  }
  const whatsapp = channel('whatsapp')
  if (whatsapp?.provider === 'dialog360') whatsapp.provider = '360dialog'
  return {
    email_enabled: settings.email_enabled === true,
    // The first time e-mail is turned on, both come with it.
    confirmation_enabled: isNew || settings.confirmation_enabled === true,
    reminder_enabled: isNew || settings.reminder_enabled === true,
    reminder_hours_before: typeof settings.reminder_hours_before === 'number' ? settings.reminder_hours_before : 24,
    sender_name: settings.sender_name ?? null,
    reply_to_email: settings.reply_to_email ?? null,
    whatsapp,
    sms: channel('sms'),
    /** Which keys are stored, such as "sms.twilio_auth_token". */
    saved_secrets: SECRETS.filter(([name, key]) => {
      const value = settings[name]
      return isObject(value) && Boolean(value[key])
    }).map((path) => path.join('.')),
  }
}

/** Changes only what comes. An empty secret means that the person did not write another one. */
export function mergeSettings(stored: unknown, incoming: Json): Json {
  const merged: Json = isObject(stored) ? { ...stored } : {}
  for (const [key, value] of Object.entries(incoming)) {
    if (value === undefined || (SECRET_NAMES.has(key) && value === '')) continue
    merged[key] = isObject(value) ? mergeSettings(merged[key], value) : value
  }
  return merged
}
