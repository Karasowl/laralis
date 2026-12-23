#!/usr/bin/env node
/**
 * Runs Laralis on a machine with no secrets, such as a Claude Code cloud session:
 * a local Convex with fake QA data plus the Next.js dev server.
 *
 *   npm run dev:cloud               start everything on http://localhost:3000
 *   npm run dev:cloud -- --reseed   same, resetting the QA data first
 *
 * See docs/ENTORNO-NUBE.md.
 */
import { spawn } from 'node:child_process'
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertLocalConvexUrl, readEnvFile } from './cloud/local-convex.mjs'

// Official Convex build. GitHub releases are reachable from a default cloud environment,
// the servers that "convex dev" uses to pick a version and create keys are not.
const BACKEND_URL =
  'https://github.com/get-convex/convex-backend/releases/download/precompiled-2026-12-21-26984c6/convex-local-backend-x86_64-unknown-linux-gnu.zip'
const BACKEND_SHA256 = '8020335d94d53b349d02deacf1e1e40e8789609f8daf8454822f5e5cfd61773e'
const INSTANCE_NAME = 'laralis-local'
const CONVEX_URL = 'http://127.0.0.1:3210'
const APP_URL = 'http://localhost:3000'

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const envPath = path.join(appDir, '.env.local')
const stateDir = path.join(appDir, '.convex', 'cloud')
const readyPath = path.join(stateDir, 'ready')
const binDir = path.join(os.homedir(), '.cache', 'laralis', BACKEND_SHA256.slice(0, 12))
const backendBin = path.join(binDir, 'convex-local-backend')

const require = createRequire(import.meta.url)
const convexBin = path.join(path.dirname(require.resolve('convex/package.json')), 'bin', 'main.js')

const children = new Set()
const log = (message) => console.log(`[dev:cloud] ${message}`)

/**
 * Variables already set on the machine win over .env.local in both Convex and Next.js,
 * so a real key or URL there would send everything to a shared deployment. Drop them.
 */
function isolatedEnv(appEnv) {
  const inherited = Object.entries(process.env).filter(
    ([name]) => !/CONVEX|^(NEXT_PUBLIC_)?AUTH_BACKEND$|^DATA_(READ|WRITE)_/.test(name)
  )
  const noProxy = [process.env.NO_PROXY, '127.0.0.1', 'localhost'].filter(Boolean).join(',')
  return {
    ...Object.fromEntries(inherited),
    ...appEnv,
    CONVEX_DEPLOYMENT: '',
    CONVEX_DEPLOY_KEY: '',
    NO_PROXY: noProxy,
    no_proxy: noProxy,
  }
}

function assertDisposableEnv() {
  if (!fs.existsSync(envPath)) return
  const env = readEnvFile(envPath)
  if (env.CONVEX_SELF_HOSTED_URL !== CONVEX_URL || env.CONVEX_DEPLOYMENT || env.CONVEX_DEPLOY_KEY) {
    throw new Error('.env.local belongs to a real setup. This command only runs on machines without one.')
  }
}

async function assertPortFree(port) {
  const busy = await new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1')
    socket.once('connect', () => socket.destroy() && resolve(true))
    socket.once('error', () => resolve(false))
  })
  if (busy) throw new Error(`port ${port} is in use. dev:cloud may already be running.`)
}

// Each child leads its own process group, so stopping it also stops what it started.
function spawnChild(command, args, options) {
  const child = spawn(command, args, { cwd: appDir, detached: true, ...options })
  children.add(child)
  child.on('exit', () => children.delete(child))
  return child
}

/** Runs a command to the end and returns its output. */
function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnChild(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (chunk) => (stdout += chunk))
    child.stderr?.on('data', (chunk) => (stderr += chunk))
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve(stdout)
      else reject(new Error(`${path.basename(command)} ${args[0]} failed:\n${stdout}${stderr}`))
    })
  })
}

/** Starts a long-running process. If it stops, everything stops. */
function startProcess(command, args, options = {}) {
  spawnChild(command, args, { stdio: 'inherit', ...options }).on('exit', (code) => shutdown(code ?? 1))
}

function shutdown(code) {
  for (const child of children) {
    try {
      // Same signal as Ctrl+C, the one "convex dev" uses to stop Next.js too.
      process.kill(-child.pid, 'SIGINT')
    } catch {
      // Already gone.
    }
  }
  process.exit(code)
}

async function ensureBackend() {
  if (fs.existsSync(backendBin)) return
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('this command only supports Linux x64, the platform of cloud sessions.')
  }
  log('downloading the local Convex')
  fs.mkdirSync(binDir, { recursive: true })
  const zipPath = path.join(binDir, 'backend.zip')
  await run('curl', ['-fsSL', '--retry', '2', '-o', zipPath, BACKEND_URL])
  const sha256 = createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex')
  if (sha256 !== BACKEND_SHA256) throw new Error(`unexpected checksum for the local Convex: ${sha256}`)
  const unpackDir = path.join(binDir, 'unpacked')
  await run('python3', ['-I', '-m', 'zipfile', '-e', zipPath, unpackDir])
  fs.chmodSync(path.join(unpackDir, 'convex-local-backend'), 0o755)
  fs.renameSync(path.join(unpackDir, 'convex-local-backend'), backendBin)
  fs.rmSync(zipPath)
}

async function writeAppEnv() {
  const instanceSecret = randomBytes(32).toString('hex')
  const keygen = ['keygen', 'admin-key', '--instance-name', INSTANCE_NAME, '--instance-secret', instanceSecret]
  const values = {
    LOCAL_CONVEX_INSTANCE_SECRET: instanceSecret,
    CONVEX_SELF_HOSTED_URL: CONVEX_URL,
    CONVEX_SELF_HOSTED_ADMIN_KEY: (await run(backendBin, keygen)).trim(),
    NEXT_PUBLIC_CONVEX_URL: CONVEX_URL,
    NEXT_PUBLIC_CONVEX_SITE_URL: 'http://127.0.0.1:3211',
    CONVEX_AUTH_BRIDGE_SECRET: randomBytes(32).toString('hex'),
    CONVEX_AUTH_SESSION_SECRET: randomBytes(32).toString('hex'),
    AUTH_BACKEND: 'convex',
    NEXT_PUBLIC_AUTH_BACKEND: 'convex',
    DATA_READ_BACKEND: 'convex',
    DATA_WRITE_MODE: 'convex',
    NEXT_PUBLIC_APP_URL: APP_URL,
    // The inbox still creates a Supabase client when it opens. These values reach nothing.
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'disabled',
  }
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`)
  fs.writeFileSync(envPath, `# Local values generated by scripts/cloud-dev.mjs\n${lines.join('\n')}\n`)
}

function startBackend(env) {
  startProcess(
    backendBin,
    [
      '--interface', '127.0.0.1',
      '--instance-name', INSTANCE_NAME,
      '--instance-secret', env.LOCAL_CONVEX_INSTANCE_SECRET,
      '--local-storage', path.join(stateDir, 'storage'),
      '--disable-beacon',
      path.join(stateDir, 'db.sqlite3'),
    ],
    { stdio: 'ignore', env: isolatedEnv({}) }
  )
}

async function waitForUrl(url) {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    const response = await fetch(url).catch(() => null)
    if (response?.ok) return
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`${url} did not answer in 2 minutes`)
}

async function configureBackend(env) {
  const convex = (...args) => run(process.execPath, [convexBin, ...args], { env: isolatedEnv(env) })
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const values = {
    CONVEX_AUTH_BRIDGE_SECRET: env.CONVEX_AUTH_BRIDGE_SECRET,
    CONVEX_TEST_HELPERS_ENABLED: '1',
    SITE_URL: APP_URL,
    JWT_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).trimEnd().replace(/\n/g, ' '),
    JWKS: JSON.stringify({ keys: [{ use: 'sig', ...publicKey.export({ format: 'jwk' }) }] }),
  }
  await convex('dev', '--once', '--typecheck', 'disable')
  for (const [name, value] of Object.entries(values)) await convex('env', 'set', '--', name, value)
}

async function main() {
  process.on('SIGINT', () => shutdown(0))
  process.on('SIGTERM', () => shutdown(0))

  assertDisposableEnv()
  await assertPortFree(3000)
  await assertPortFree(3210)
  await ensureBackend()

  // "ready" is written last, so an interrupted first run starts over instead of half working.
  const firstRun = !fs.existsSync(readyPath) || !fs.existsSync(envPath)
  if (firstRun) {
    fs.rmSync(stateDir, { recursive: true, force: true })
    fs.mkdirSync(stateDir, { recursive: true })
    await writeAppEnv()
  }
  const env = readEnvFile(envPath)
  assertLocalConvexUrl(env.NEXT_PUBLIC_CONVEX_URL)

  startBackend(env)
  await waitForUrl(`${CONVEX_URL}/version`)

  if (firstRun) {
    log('publishing the Convex functions')
    await configureBackend(env)
  }
  if (firstRun || process.argv.includes('--reseed')) {
    log('loading the QA dataset')
    const seedArgs = ['scripts/qa-stage-seed.mjs', '--apply', '--local-convex']
    await run(process.execPath, seedArgs, { env: isolatedEnv(env), stdio: ['ignore', 'inherit', 'inherit'] })
  }
  fs.writeFileSync(readyPath, '')

  // Convex publishes the functions, opens Next.js and keeps watching both.
  const devArgs = ['dev', '--typecheck', 'disable', '--start', 'npx next dev -p 3000']
  startProcess(process.execPath, [convexBin, ...devArgs], { env: isolatedEnv(env) })
  // The browser can get a half-written script while Next.js compiles for the first time,
  // which leaves the page dead. Compile it before announcing the app.
  await waitForUrl(`${APP_URL}/auth/login`)
  log(`ready. Sign in at ${APP_URL} as qa-owner@laralis.test (password: DEFAULT_PASSWORD in scripts/qa-stage-seed.mjs)`)
}

main().catch((error) => {
  console.error(`[dev:cloud] ${error.message}`)
  shutdown(1)
})
