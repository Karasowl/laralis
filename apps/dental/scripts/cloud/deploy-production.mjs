#!/usr/bin/env node
/**
 * Publishes the Convex functions to production. Only when the owner asks for it.
 *
 *   npm run convex:prod               shows what would change
 *   npm run convex:prod -- --deploy   publishes
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { productionConvexEnv } from './real-services.mjs'

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const convexDir = path.dirname(createRequire(import.meta.url).resolve('convex/package.json'))
const publish = process.argv.includes('--deploy')

try {
  const uncommitted = execFileSync('git', ['status', '--porcelain', '--', 'convex'], { cwd: appDir, encoding: 'utf8' })
  if (publish && uncommitted) throw new Error(`commit these files before publishing them:\n${uncommitted}`)

  const args = [path.join(convexDir, 'bin', 'main.js'), 'deploy', ...(publish ? [] : ['--dry-run'])]
  const { status } = spawnSync(process.execPath, args, { cwd: appDir, env: productionConvexEnv(), stdio: 'inherit' })
  if (status === 0 && !publish) console.log('[convex:prod] nothing was published. Add "-- --deploy" to publish.')
  process.exitCode = status ?? 1
} catch (error) {
  console.error(`[convex:prod] ${error.message}`)
  process.exitCode = 1
}
