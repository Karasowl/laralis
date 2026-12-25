import { cookies, headers } from 'next/headers';
import { supabaseAdmin } from './supabaseAdmin';
import { createClient } from './supabase/server';
import { getConvexSessionFromCookieStore, isConvexAuthEnabled, getAuthBackend } from './auth/convex-session';
import { convexUserHasClinicAccess } from './convex/server';
import { getSignedInAccess, getUserAccess, isInvalidSessionError } from './auth/request-access';
import { canEnterClinic, defaultClinicId, findClinic, type AccessSnapshot } from '@/convex/lib/accessRules';
import { shouldReturnConvexData } from './data-backend';
import { TAB_CLINIC_HEADER } from './tab-clinic';

const CLINIC_COOKIE_NAME = 'clinicId';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ClinicContextSuccess {
  clinicId: string;
  userId: string;
}

export interface ClinicContextError {
  status: number;
  message: string;
}

export function getClinicIdFromCookies(cookieStore: ReturnType<typeof cookies>): string | null {
  const cookie = cookieStore.get(CLINIC_COOKIE_NAME);
  return cookie?.value || null;
}

/**
 * Does nothing when the request already brings that clinic. The browser changes the cookie before
 * asking, and by the time this answer arrives the person may have chosen another one.
 */
export function setClinicIdCookie(
  clinicId: string,
  store: ReturnType<typeof cookies> | null = null
) {
  const cookieStore = store ?? cookies();
  if (getClinicIdFromCookies(cookieStore) === clinicId) return;
  cookieStore.set(CLINIC_COOKIE_NAME, clinicId, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 30, // 30 days
    path: '/',
  });
}

export function clearClinicIdCookie(store: ReturnType<typeof cookies> | null = null) {
  const cookieStore = store ?? cookies();
  cookieStore.delete(CLINIC_COOKIE_NAME);
}

async function getFirstClinicIdForUser(userId: string): Promise<string | null> {
  const { data: workspaces, error: wsErr } = await supabaseAdmin
    .from('workspaces')
    .select('id')
    .eq('owner_id', userId);

  if (wsErr || !workspaces || workspaces.length === 0) return null;

  const { data: clinics, error } = await supabaseAdmin
    .from('clinics')
    .select('id, workspace_id')
    .in('workspace_id', workspaces.map(w => w.id))
    .order('created_at', { ascending: true })
    .limit(1);

  if (error || !clinics || clinics.length === 0) return null;
  return clinics[0].id;
}

async function getFirstAccessibleClinicIdForUser(userId: string): Promise<string | null> {

  const workspaceIds = new Set<string>();

  const { data: ownedWorkspaces, error: ownedError } = await supabaseAdmin

    .from('workspaces')

    .select('id')

    .eq('owner_id', userId);



  if (!ownedError) {

    for (const workspace of ownedWorkspaces || []) {

      workspaceIds.add(workspace.id);

    }

  }



  for (const table of ['workspace_users', 'workspace_members']) {

    const { data: memberships, error } = await supabaseAdmin

      .from(table)

      .select('workspace_id')

      .eq('user_id', userId)

      .eq('is_active', true);



    if (error) {

      console.warn(`[clinic] Failed fetching ${table} memberships`, error.message);

      continue;

    }



    for (const membership of memberships || []) {

      if (membership.workspace_id) {

        workspaceIds.add(membership.workspace_id);

      }

    }

  }



  if (workspaceIds.size === 0) return getFirstClinicIdForUser(userId);



  const { data: clinics, error } = await supabaseAdmin

    .from('clinics')

    .select('id, workspace_id')

    .in('workspace_id', Array.from(workspaceIds))

    .order('created_at', { ascending: true })

    .limit(1);



  if (error || !clinics || clinics.length === 0) return null;

  return clinics[0].id;

}



function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

async function hasClinicAccess(
  supabase: ReturnType<typeof createClient>,
  clinicId: string,

  userId?: string
): Promise<boolean> {
  if (!isUuid(clinicId)) return false;

  // Convex authorization branch (flag-gated; default Supabase). The full
  // Convex-auth path is handled by resolveConvexClinicContext above; this covers
  // the Supabase-session path when the permission domain is routed to Convex.
  if (getAuthBackend() === 'convex' || shouldReturnConvexData('role_permissions')) {
    const resolvedUserId = userId || (await supabase.auth.getUser()).data.user?.id;
    if (!resolvedUserId || !isUuid(resolvedUserId)) return false;
    try {
      return Boolean(await convexUserHasClinicAccess(resolvedUserId, clinicId));
    } catch (convexError) {
      console.error('[clinic] Convex clinic access error', convexError);
      return false;
    }
  }

  const { data, error } = await supabase.rpc('user_has_clinic_access', {
    clinic_id: clinicId,
  });

  if (error) {
    console.error('[clinic] Failed verifying access to clinic', error.message);
  } else if (data) {

    return true;
  }

  const resolvedUserId = userId || (await supabase.auth.getUser()).data.user?.id;
  if (!resolvedUserId) return false;

  const { data: clinic, error: clinicError } = await supabaseAdmin
    .from('clinics')
    .select('id, workspace_id')
    .eq('id', clinicId)
    .maybeSingle();

  if (clinicError || !clinic?.workspace_id) {
    if (clinicError) {
      console.error('[clinic] Failed loading clinic workspace for access fallback', clinicError.message);
    }
    return false;
  }

  const { data: ownedWorkspace, error: ownerError } = await supabaseAdmin
    .from('workspaces')
    .select('id')
    .eq('id', clinic.workspace_id)
    .eq('owner_id', resolvedUserId)
    .maybeSingle();

  if (ownerError) {
    console.error('[clinic] Failed verifying workspace owner clinic access', ownerError.message);
    return false;
  }

  return Boolean(ownedWorkspace);
}

/**
 * Picks the clinic of a request for an identity that Convex already verified.
 *
 * The clinicId cookie is the clinic the person chose on screen. A request that names another clinic
 * works on that one and leaves the cookie alone: a second tab, or a clinic without access, must not
 * change what the rest of the app is showing. When that clinic was taken from the person, what they
 * save cannot end up in another one either, so only a request that `canMove` answers with it.
 */
function resolveConvexClinicContext({
  access,
  sessionClinicId,
  requestedClinicId,
  cookieStore,
  canMove,
}: ClinicContextRequest & {
  access: AccessSnapshot;
  sessionClinicId?: string | null;
}): ClinicContextSuccess | { error: ClinicContextError } {
  const cookieClinicId = getClinicIdFromCookies(cookieStore);
  const canUse = (clinicId: string | null | undefined): clinicId is string =>
    isUuid(clinicId) && canEnterClinic(access, clinicId);
  const denied = { error: { status: 403, message: 'Clinic access denied' } };
  const isStale = cookieClinicId !== null && !canUse(cookieClinicId);
  const wasTaken = isStale && findClinic(access, cookieClinicId) !== null;

  if (isUuid(requestedClinicId)) {
    if (!canUse(requestedClinicId)) {
      if (isStale && !wasTaken) clearClinicIdCookie(cookieStore);
      return denied;
    }
    if (cookieClinicId === null || (isStale && !wasTaken)) setClinicIdCookie(requestedClinicId, cookieStore);
    return { clinicId: requestedClinicId, userId: access.userId };
  }

  const clinicId = [cookieClinicId, sessionClinicId, defaultClinicId(access)].find(canUse);
  if (!clinicId) {
    if (cookieClinicId) clearClinicIdCookie(cookieStore);
    return denied;
  }
  if (wasTaken && !canMove) return denied;
  setClinicIdCookie(clinicId, cookieStore);
  return { clinicId, userId: access.userId };
}

interface ClinicContextRequest {
  requestedClinicId?: string | null;
  cookieStore: ReturnType<typeof cookies>;
  /** For the answer that tells the screen which clinic is active: it can be another than in the cookie. */
  canMove?: boolean;
}

/** The clinic of the tab that sends the request. The cookie can have the one of another tab. */
function clinicNamedByTheTab(): string | null {
  try {
    return headers().get(TAB_CLINIC_HEADER);
  } catch {
    // Outside of a request there is no tab.
    return null;
  }
}

export async function resolveClinicContext({
  requestedClinicId: clinicInTheRequest,
  cookieStore,
  canMove,
}: ClinicContextRequest): Promise<ClinicContextSuccess | { error: ClinicContextError }> {
  const requestedClinicId = isUuid(clinicInTheRequest) ? clinicInTheRequest : clinicNamedByTheTab();
  const authBackend = getAuthBackend();

  // Both Convex session forms are verified identities: the signed cookie and the
  // @convex-dev/auth token. Resolve them before creating a Supabase client so dual mode
  // does not make a redundant network request to Supabase on every authenticated call.
  if (isConvexAuthEnabled()) {
    try {
      const session = await getConvexSessionFromCookieStore(cookieStore);
      const access = session ? await getUserAccess(session.sub) : await getSignedInAccess();
      if (access) {
        return resolveConvexClinicContext({
          access,
          sessionClinicId: session?.clinicId,
          requestedClinicId,
          cookieStore,
          canMove,
        });
      }
    } catch (error) {
      // An expired session has to say so, or the browser cannot renew it. Anything else is
      // Convex not answering, which must not look like being signed out.
      if (!isInvalidSessionError(error)) {
        console.error('[clinic] Failed resolving Convex clinic context', error);
        return { error: { status: 503, message: 'Service unavailable' } };
      }
      return { error: { status: 401, message: 'Unauthorized' } };
    }
  }

  if (authBackend === 'convex') {
    return { error: { status: 401, message: 'Unauthorized' } };
  }

  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: { status: 401, message: 'Unauthorized' } };
  }

  const candidateClinicIds: string[] = [];
  const normalizedRequested = requestedClinicId && isUuid(requestedClinicId)
    ? requestedClinicId
    : null;

  if (normalizedRequested) {
    const canAccessRequested = await hasClinicAccess(supabase, normalizedRequested, user.id);
    if (!canAccessRequested) {
      return { error: { status: 403, message: 'Clinic access denied' } };
    }
    candidateClinicIds.push(normalizedRequested);
  }

  const cookieClinicId = getClinicIdFromCookies(cookieStore);
  if (isUuid(cookieClinicId) && !candidateClinicIds.includes(cookieClinicId)) {
    candidateClinicIds.push(cookieClinicId);
  }

  if (candidateClinicIds.length === 0) {
    const fallbackClinicId = await getFirstAccessibleClinicIdForUser(user.id);
    if (fallbackClinicId && !candidateClinicIds.includes(fallbackClinicId)) {
      candidateClinicIds.push(fallbackClinicId);
    }
  }

  for (const clinicId of candidateClinicIds) {
    const canAccess = await hasClinicAccess(supabase, clinicId, user.id);
    if (canAccess) {
      if (!cookieClinicId || cookieClinicId !== clinicId) {
        setClinicIdCookie(clinicId, cookieStore);
      }
      return { clinicId, userId: user.id };
    }
  }

  if (cookieClinicId) {
    clearClinicIdCookie(cookieStore);
  }

  return { error: { status: 403, message: 'Clinic access denied' } };
}

export async function getClinicIdOrDefault(
  cookieStore: ReturnType<typeof cookies>
): Promise<string | null> {
  const result = await resolveClinicContext({ cookieStore });
  if ('error' in result) {
    return null;
  }
  return result.clinicId;
}
