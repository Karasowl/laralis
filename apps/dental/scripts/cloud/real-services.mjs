/**
 * Real keys for dev:cloud. The cloud environment provides them as LARALIS_REAL_<NAME>, a name
 * that nothing else reads, so tests, builds and plain Convex commands cannot use them.
 * Details: docs/ENTORNO-NUBE.md.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createLocalConvexSeedClient } from './local-convex.mjs'

const PREFIX = 'LARALIS_REAL_'
// Same login as the QA dataset, so the instructions are the same in both modes.
const LOCAL_OWNER = { email: 'qa-owner@laralis.test', password: 'LaralisQA!2026' }
const APP_KEYS = [
  'AI_LLM_PROVIDER', 'AI_STT_PROVIDER', 'AI_TTS_PROVIDER',
  'OPENROUTER_API_KEY', 'DEEPGRAM_API_KEY',
  'RESEND_API_KEY', 'EMAIL_FROM', 'EMAIL_FROM_NAME',
  'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER',
]

// Sign-in secrets and invitations of real people, and what would reach their phones and calendars.
const SKIPPED_TABLES = [
  'authAccounts', 'authSessions', 'authRefreshTokens', 'authVerificationCodes', 'authVerifiers',
  'authRateLimits', 'auth_password_credentials', 'auth_password_reset_tokens', 'verification_codes',
  'user_settings', 'invitations', 'push_subscriptions', 'clinic_google_calendar',
]
const SENDER_SECRETS = ['twilio_account_sid', 'twilio_auth_token', 'dialog360_api_key']

const COPY_ZIP_WITHOUT_TABLES = `
import sys, zipfile
source, target, *skipped = sys.argv[1:]
with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as new:
    for item in old.infolist():
        if not set(item.filename.split('/')) & set(skipped):
            new.writestr(item, old.read(item))
`

/** The app keys present in the cloud environment, under the names that the app reads. */
export function realAppKeys() {
  return Object.fromEntries(
    APP_KEYS.filter((name) => process.env[PREFIX + name]).map((name) => [name, process.env[PREFIX + name]])
  )
}

/** Environment that points the Convex CLI at production. Only for reading a copy and for convex:prod. */
export function productionConvexEnv() {
  const deployKey = process.env[`${PREFIX}CONVEX_DEPLOY_KEY`]
  if (!deployKey?.startsWith('prod:')) {
    throw new Error(`${PREFIX}CONVEX_DEPLOY_KEY is missing or is not a production key. See docs/ENTORNO-NUBE.md.`)
  }
  return {
    ...process.env,
    CONVEX_DEPLOY_KEY: deployKey,
    CONVEX_DEPLOYMENT: '',
    CONVEX_SELF_HOSTED_URL: '',
    CONVEX_SELF_HOSTED_ADMIN_KEY: '',
  }
}

/** Downloads a copy of production into the local Convex. Production is only read. The caller deletes workDir. */
export async function loadProductionCopy({ run, convexBin, workDir, localEnv }) {
  const fullZip = path.join(workDir, 'production.zip')
  const localZip = path.join(workDir, 'local.zip')
  await run(process.execPath, [convexBin, 'export', '--path', fullZip], { env: productionConvexEnv() })
  await run('python3', ['-I', '-c', COPY_ZIP_WITHOUT_TABLES, fullZip, localZip, ...SKIPPED_TABLES])
  await run(process.execPath, [convexBin, 'import', '--replace-all', '-y', localZip], { env: localEnv })
}

/** Adds a local owner to every workspace of the copy. Nobody's real password is needed. */
export async function addLocalOwner(appDir) {
  const client = createLocalConvexSeedClient(appDir)
  const { data } = await client.auth.admin.createUser({ ...LOCAL_OWNER, user_metadata: { full_name: 'QA owner' } })
  const { data: workspaces, error } = await client.from('workspaces').select()
  if (error) throw new Error(error.message)
  await client.from('workspace_users').insert(
    workspaces.map((workspace) => ({
      workspace_id: workspace.id,
      user_id: data.user.id,
      role: 'owner',
      is_active: true,
      allowed_clinics: [],
      custom_permissions: {},
      joined_at: new Date().toISOString(),
    }))
  )
}

/**
 * Moves the messaging credentials out of the clinics and into a file that only the message guard
 * reads. Any other process connected to this database cannot send anything. The QA clinics have
 * no real credentials, so they get the ones in the environment.
 */
export async function moveSenderSecrets(appDir, sendersPath, twilio = {}) {
  const client = createLocalConvexSeedClient(appDir)
  const { data: clinics, error } = await client.from('clinics').select()
  if (error) throw new Error(error.message)

  const senders = {}
  const hide = (clinicId, channel, settings) => {
    const own = { ...settings, ...twilio }
    const marker = `dev-cloud-${clinicId}-${channel}`
    const secrets = SENDER_SECRETS.filter((field) => own[field])
    senders[marker] = Object.fromEntries(secrets.map((field) => [field, own[field]]))
    return { ...own, ...Object.fromEntries(secrets.map((field) => [field, marker])) }
  }
  const rows = clinics.map(({ _id, _creationTime, notification_settings: settings, ...clinic }) => ({
    ...clinic,
    notification_settings: {
      ...settings,
      sms: hide(clinic.id, 'sms', settings?.sms),
      whatsapp: hide(clinic.id, 'whatsapp', settings?.whatsapp),
    },
  }))
  fs.writeFileSync(sendersPath, JSON.stringify(senders), { mode: 0o600 })
  await client.from('clinics').insert(rows)
}
