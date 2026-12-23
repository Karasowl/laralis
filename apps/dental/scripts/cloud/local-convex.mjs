import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { ConvexHttpClient } from 'convex/browser'
import { anyApi } from 'convex/server'

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost'])

export function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {}
  const env = {}
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (match) env[match[1]] = match[2].replace(/\s+#.*$/, '').replace(/^(['"])(.*)\1$/, '$2')
  }
  return env
}

/** Fake data must never reach a shared deployment, so only a local URL is accepted. */
export function assertLocalConvexUrl(url) {
  if (!url || !LOCAL_HOSTS.has(new URL(url).hostname)) {
    throw new Error(`Refusing to write: ${url || 'missing NEXT_PUBLIC_CONVEX_URL'} is not a local Convex.`)
  }
}

export function connectLocalConvex(appDir) {
  const env = readEnvFile(path.join(appDir, '.env.local'))
  assertLocalConvexUrl(env.NEXT_PUBLIC_CONVEX_URL)
  return {
    convex: new ConvexHttpClient(env.NEXT_PUBLIC_CONVEX_URL, { logger: false }),
    secret: env.CONVEX_AUTH_BRIDGE_SECRET,
  }
}

function stableUuid(value) {
  const hex = createHash('sha256').update(value).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

// Same encoding as lib/convex/legacy.ts: Convex rejects field names such as "patients.view".
function encodeRow(value) {
  if (Array.isArray(value)) return value.map(encodeRow)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, child]) => child !== undefined)
      .map(([key, child]) => [
        key.replace(/[^A-Za-z0-9_]/gu, (char) => `_u${char.codePointAt(0).toString(16)}_`),
        encodeRow(child),
      ])
  )
}

/** SQL ILIKE: "%" is any text, "_" is any character. Empty columns never match. */
function matchesIlike(value, pattern) {
  if (value === null || value === undefined) return false
  const source = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')
  return new RegExp(`^${source}$`, 'is').test(String(value))
}

/** PostgREST "or" filter, limited to the operator the QA tasks use: "name.ilike.%x%,email.ilike.%x%". */
function parseOrFilter(expression) {
  const conditions = expression.split(',').map((condition) => {
    const match = /^(\w+)\.ilike\.(.*)$/.exec(condition)
    if (!match) throw new Error(`Unsupported "or" filter on a local Convex: ${condition}`)
    return match.slice(1)
  })
  return (row) => conditions.some(([column, pattern]) => matchesIlike(row[column], pattern))
}

/**
 * The small part of the Supabase client that qa-stage-seed.mjs and the Cypress QA tasks
 * use, backed by a local Convex. It keeps one QA dataset for both backends.
 */
export function createLocalConvexSeedClient(appDir) {
  const { convex, secret } = connectLocalConvex(appDir)

  const upsert = (table, row) =>
    convex.mutation(anyApi.migration.upsertByLegacyId, { secret, table, legacyId: row.id, row: encodeRow(row) })
  const list = (table) => convex.query(anyApi.migration.listTable, { secret, table, limit: 10000 })

  async function insertRows(table, rows) {
    const now = new Date().toISOString()
    const inserted = rows.map((row) => ({ id: randomUUID(), created_at: now, updated_at: now, ...row }))
    for (const row of inserted) await upsert(table, row)
    return inserted
  }

  async function updateRows(table, rows, values) {
    const changes = { updated_at: new Date().toISOString(), ...values }
    for (const row of rows) await upsert(table, { ...changes, id: String(row.legacyId) })
    return rows.map((row) => ({ ...row, ...changes }))
  }

  async function run({ table, action, rows, values, conflict, filters, compare, limit }) {
    if (action === 'insert') return insertRows(table, rows)

    const current = await list(table)
    if (action === 'upsert') {
      const saved = []
      for (const row of rows) {
        const existing = current.filter((candidate) => conflict.every((column) => candidate[column] === row[column]))
        saved.push(...(existing.length ? await updateRows(table, existing, row) : await insertRows(table, [row])))
      }
      return saved
    }

    const matches = current.filter((row) => filters.every((matchesRow) => matchesRow(row)))
    if (action === 'update') return updateRows(table, matches, values)
    if (action === 'delete') {
      for (const row of matches) {
        await convex.mutation(anyApi.migration.deleteByLegacyId, { secret, table, legacyId: String(row.legacyId) })
      }
      return null
    }
    return matches.sort(compare).slice(0, limit)
  }

  /** Like PostgREST: single() fails without exactly one row, maybeSingle() accepts none. */
  function pickRow(rows, rowMode) {
    if (!rowMode) return rows
    if (rows.length > 1 || (rows.length === 0 && rowMode === 'single')) {
      throw new Error(`expected one row and found ${rows.length}`)
    }
    return rows[0] ?? null
  }

  function from(table) {
    const state = { table, action: 'select', filters: [], compare: () => 0 }
    const set = (changes) => Object.assign(state, changes) && builder
    const filter = (matchesRow) => state.filters.push(matchesRow) && builder
    const builder = {
      select: () => builder,
      insert: (rows) => set({ action: 'insert', rows: [rows].flat() }),
      upsert: (rows, { onConflict = 'id' } = {}) =>
        set({ action: 'upsert', rows: [rows].flat(), conflict: onConflict.split(',') }),
      update: (values) => set({ action: 'update', values }),
      delete: () => set({ action: 'delete' }),
      eq: (column, value) => filter((row) => row[column] === value),
      in: (column, values) => filter((row) => values.includes(row[column])),
      // Convex leaves out the columns that Postgres stores as NULL.
      is: (column, value) => filter((row) => (row[column] ?? null) === value),
      gte: (column, value) => filter((row) => row[column] >= value),
      ilike: (column, pattern) => filter((row) => matchesIlike(row[column], pattern)),
      or: (expression) => filter(parseOrFilter(expression)),
      order: (column, { ascending = true } = {}) =>
        set({ compare: (a, b) => ((a[column] > b[column]) - (a[column] < b[column])) * (ascending ? 1 : -1) }),
      limit: (count) => set({ limit: count }),
      single: () => set({ rowMode: 'single' }),
      maybeSingle: () => set({ rowMode: 'maybeSingle' }),
      then: (resolve, reject) =>
        run(state)
          .then((rows) => pickRow(rows, state.rowMode))
          .then(
            (data) => ({ data, error: null }),
            (error) => ({
              data: null,
              // Same code Postgres returns, so the seed skips its optional tables.
              error: { code: /Unsupported Convex migration table/.test(error.message) ? '42P01' : undefined, message: error.message },
            })
          )
          .then(resolve, reject),
    }
    return builder
  }

  const users = 'supabase_auth_users'
  const admin = {
    async listUsers() {
      return { data: { users: await list(users) }, error: null }
    },
    async deleteUser(id) {
      await convex.mutation(anyApi.migration.deleteByLegacyId, { secret, table: users, legacyId: id })
      return { error: null }
    },
    async createUser({ email, password, user_metadata }) {
      const user = { id: stableUuid(email), email, user_metadata, email_confirmed_at: new Date().toISOString() }
      await upsert(users, user)
      await convex.mutation(anyApi.authMigration.seedAuthUsersFromMirror, { secret })
      await convex.action(anyApi.testHelpers.createTestPasswordAccount, { secret, email, password })
      return { data: { user }, error: null }
    },
    async generateLink() {
      return { data: null, error: { message: 'the app still checks this code with Supabase Auth' } }
    },
  }

  return { from, auth: { admin } }
}

/**
 * System rows that Postgres created through migrations: role permissions and system
 * categories. Read from the same SQL files.
 */
export async function seedSystemRows(appDir) {
  const { convex, secret } = connectLocalConvex(appDir)
  const readSql = (name) => fs.readFileSync(path.join(appDir, '..', '..', 'supabase', 'migrations', name), 'utf8')
  const rows = []

  const permission = /\('(\w+)',\s*'(workspace|clinic)',\s*'(\w+)',\s*'(\w+)',\s*(true|false)\)/g
  for (const file of ['71_seed_role_permissions.sql', '75_seed_missing_permissions.sql']) {
    for (const [, role, scope, resource, action, allowed] of readSql(file).matchAll(permission)) {
      const id = stableUuid(`role:${role}:${scope}:${resource}:${action}`)
      rows.push(['role_permissions', { id, role, scope, resource, action, allowed: allowed === 'true' }])
    }
  }

  const categoryId = (type, parent, name) => stableUuid(`category:${type}:${parent}:${name}`)
  const category =
    /\('(\w+)',\s*'([^']+)',\s*'([^']+)',\s*true,(?:\s*true,)?\s*(\d+)(?:,\s*NULL,\s*(?:NULL|cat_(\w+)_id))?\)/g
  for (const file of ['08_categories_system.sql', '20_marketing_system.sql', '42_fix_expense_categories_hierarchy.sql']) {
    for (const [, type, name, displayName, order, parent] of readSql(file).matchAll(category)) {
      rows.push(['categories', {
        id: categoryId(type, parent ?? '', name),
        entity_type: type,
        name,
        display_name: displayName,
        display_order: Number(order),
        parent_id: parent ? categoryId(type, '', parent) : null,
        clinic_id: null,
        is_system: true,
        is_active: true,
      }])
    }
  }

  const counts = {}
  for (const [table, row] of rows) {
    await convex.mutation(anyApi.migration.upsertByLegacyId, { secret, table, legacyId: row.id, row })
    counts[table] = (counts[table] ?? 0) + 1
  }
  return counts
}
