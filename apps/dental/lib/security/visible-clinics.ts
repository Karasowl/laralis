/**
 * Which clinics and workspaces a person can open, and what any member may know about them.
 * Convex has no row level security: the routes that list them have to go through here.
 */
import type { cookies } from 'next/headers'
import { getClinicIdFromCookies, resolveClinicContext, setClinicIdCookie } from '@/lib/clinic'
import {
  convexUserHasClinicAccess,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByWorkspace,
  userHasActiveWorkspaceMembershipFromConvex,
} from '@/lib/convex/server'
import { toStoredRow, withoutCredentials, type StoredRow } from '@/lib/snapshots'

type Row = Record<string, unknown>
type CookieStore = ReturnType<typeof cookies>

/**
 * The clinic without its notification settings, which carry the keys of the SMS and WhatsApp
 * accounts. They have their own route, with its own permission.
 */
function publicClinic(clinic: StoredRow): StoredRow {
  const visible = withoutCredentials(clinic)
  delete visible.notification_settings
  return visible
}

/** Clinics of these workspaces that the person can open, by name. */
export async function listVisibleClinics(userId: string, workspaceIds: string[]): Promise<StoredRow[]> {
  const perWorkspace = await Promise.all(
    workspaceIds.map(async (workspaceId) => {
      const [workspace, documents] = await Promise.all([
        getConvexDocumentByLegacyId('workspaces', workspaceId) as Promise<Row | null>,
        listConvexDocumentsByWorkspace('clinics', workspaceId) as Promise<Row[]>,
      ])
      const clinics = documents.map(toStoredRow).filter((clinic) => clinic.is_active !== false)
      if (workspace?.owner_id === userId) return clinics
      const access = await Promise.all(clinics.map((clinic) => convexUserHasClinicAccess(userId, clinic.id)))
      return clinics.filter((_, index) => access[index])
    })
  )
  return perWorkspace
    .flat()
    .map(publicClinic)
    .sort((left, right) => String(left.name ?? '').localeCompare(String(right.name ?? '')))
}

/** A person removed from the team can still have rows in the old workspace_members table. */
export async function isWorkspaceVisible(userId: string, workspace: { id?: unknown; owner_id?: unknown }) {
  if (workspace.owner_id === userId) return true
  return userHasActiveWorkspaceMembershipFromConvex(String(workspace.id), userId)
}

/**
 * The clinic that the other routes answer for. Right after signing in there is no cookie, and
 * each route would choose by itself: this makes the screen and the data agree.
 */
export async function ensureCurrentClinic(cookieStore: CookieStore, clinics: StoredRow[]): Promise<string | null> {
  const isVisible = (id: string | null) => clinics.some((clinic) => clinic.id === id)
  const selected = getClinicIdFromCookies(cookieStore)
  if (selected && isVisible(selected)) return selected

  const context = await resolveClinicContext({ cookieStore })
  const resolved = 'error' in context ? null : context.clinicId
  const current = isVisible(resolved) ? resolved : (clinics[0]?.id ?? null)
  if (current && current !== resolved) setClinicIdCookie(current, cookieStore)
  return current
}

/** The same list with one of its rows at the start. */
export function withFirst<T extends { id?: unknown }>(rows: T[], id: unknown): T[] {
  const first = rows.find((row) => row.id === id)
  return first ? [first, ...rows.filter((row) => row !== first)] : rows
}
