'use client';

import { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef, useMemo } from 'react';
import useSWR from 'swr';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { withRedirect } from '@/components/auth/safe-redirect';
import { ApiError, SESSION_URL, getJson, getJsonNow, requestErrorMessage, setSignedIn } from '@/lib/api/browser';
import { useOnScreen } from '@/lib/api/browser-cache';
import { closeSession } from '@/lib/auth/close-session';
import { pageInTheOther, untilFreeToLeave } from '@/lib/leave-page';
import { hasUnsavedWork } from '@/hooks/use-unsaved-work';
import type { EffectivePermissions } from '@/lib/permissions/effective';
import { storeOpenedClinic, storeWorkspaceCookie, storedClinicId, storedWorkspaceId, tabClinicId } from './active-clinic';
import { keepsOpenWindow, signedOutOnPurpose } from './open-window';
import { useActiveClinic } from './use-active-clinic';
import { isAppPath, useWorkspaceRedirects } from './use-workspace-redirects';
import {
  chooseClinic,
  chooseWorkspace,
  isActiveWorkspace,
  isHiddenWorkspace,
  type AppUser,
  type Clinic,
  type Workspace,
  type WorkspaceSession,
} from './workspace-selection';

interface WorkspaceContextType {
  user: AppUser | null;
  workspace: Workspace | null;
  workspaces: Workspace[];
  currentClinic: Clinic | null;
  /** Those of the active workspace. */
  clinics: Clinic[];
  /** All the ones they can work in, also in their other workspaces. */
  openableClinics: Clinic[];
  /** What the person can do in the active clinic. Null while it is not known, or without access to any. */
  access?: EffectivePermissions | null;
  /** True until the first answer of the server. It is not over when that answer fails. */
  loading: boolean;
  error: string | null;
  setWorkspace: (workspace: Workspace) => void;
  setCurrentClinic: (clinic: Clinic | null) => void;
  refreshWorkspaces: () => Promise<void>;
  refreshClinics: () => Promise<void>;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const nothing = async () => {};
const WorkspaceContext = createContext<WorkspaceContextType>({
  user: null,
  workspace: null,
  workspaces: [],
  currentClinic: null,
  clinics: [],
  openableClinics: [],
  loading: true,
  error: null,
  setWorkspace: () => {},
  setCurrentClinic: () => {},
  refreshWorkspaces: nothing,
  refreshClinics: nothing,
  refreshUser: nothing,
  signOut: nothing,
});

/** What the person picked in this tab. It counts until the server answers again, knowing it. */
interface Choice {
  madeWith?: WorkspaceSession;
  workspace?: Workspace;
  clinic?: Clinic;
}

/** The ids that this tab was showing. */
interface Shown {
  userId?: string;
  workspaceId?: string;
  clinicId?: string;
}

/**
 * The session, or null when nobody is signed in. If it expires while the person fills in a window, that is
 * a failure and not an answer, so the screen stays as it was.
 */
async function loadSession(url: string, shown: { current: Shown }): Promise<WorkspaceSession | null> {
  try {
    return await inClinicOfTab(url, await getJson<WorkspaceSession>(url), shown);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && !keepsOpenWindow()) return null;
    throw error;
  }
}

/**
 * The session is for the clinic of the cookie, which can be the one of another tab. This one never passes to
 * it with the screen as it is, or what they are writing here would be saved in the other clinic.
 */
async function inClinicOfTab(url: string, session: WorkspaceSession, shown: { current: Shown }) {
  const clinicId = tabClinicId();
  if (!clinicId || session.access?.clinicId === clinicId) return session;
  if (session.clinics.some(({ id }) => id === clinicId)) {
    const own = await getJson<WorkspaceSession>(`${url}?clinicId=${clinicId}`);
    if (own.access) return own;
  }
  // The page is only opening, or somebody else signed in and it is about to load again.
  if (shown.current.clinicId !== clinicId || shown.current.userId !== session.user.id) return session;
  void leaveLostClinic(session);
  throw new ApiError(403);
}

/**
 * The clinic on screen was deleted, or taken from the person. While something is not saved the screen stays,
 * and the server refuses to save it. Otherwise the page loads from the start in the clinic that opens now.
 */
async function leaveLostClinic({ access, clinics, workspaces }: WorkspaceSession) {
  await untilFreeToLeave();
  if (keepsOpenWindow() || hasUnsavedWork()) return;
  const next = clinics.find(({ id }) => id === access?.clinicId);
  if (next) {
    storeWorkspaceCookie(next.workspace_id);
    const workspace = workspaces.find(({ id }) => id === next.workspace_id);
    // Until the page is gone, what is done in it still names the clinic on screen.
    window.addEventListener('pagehide', () => storeOpenedClinic(next, workspace?.name), { once: true });
  }
  window.location.replace(pageInTheOther(window.location.pathname));
}

/**
 * Who is signed in, their workspaces and clinics, and which ones are active.
 *
 * Everything comes from one request. The active clinic is the one that the person picks, and otherwise
 * the one that the server already uses to answer, so the header and the data are always of the same one.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const pathname = usePathname() || '';
  const onSetupPath = pathname.startsWith('/setup');
  const shown = useRef<Shown>({});
  const { data: session, error, mutate } = useSWR<WorkspaceSession | null, ApiError>(
    SESSION_URL,
    (url: string) => loadSession(url, shown),
    { revalidateOnFocus: true }
  );
  useOnScreen(SESSION_URL);

  const [choice, setChoice] = useState<Choice>({});
  const active = useMemo(
    () => selectActive(session, choice, shown.current, onSetupPath),
    [session, choice, onSetupPath]
  );
  const { workspaces, workspace, clinics, openableClinics, currentClinic } = active;
  useEffect(() => {
    if (session) shown.current = { userId: session.user.id, workspaceId: workspace?.id, clinicId: currentClinic?.id };
  }, [session, workspace?.id, currentClinic?.id]);

  const loading = session === undefined && !(error && !error.passing);
  const user = session?.user ?? null;
  // Until the server answers for the clinic that was just picked, nothing is known about it.
  const access = session?.access && session.access.clinicId === currentClinic?.id ? session.access : null;

  const activate = useActiveClinic({ workspace, currentClinic, serverClinicId: session?.access?.clinicId });
  useWorkspaceRedirects({ user, workspace, loading, pathname });
  useSignedOutCleanup(session, pathname);

  const latestChoice = useRef(choice);
  const pick = useCallback(
    (change: Omit<Choice, 'madeWith'>) => {
      if (!session) return;
      const last = latestChoice.current.madeWith === session ? latestChoice.current : {};
      const next = { ...last, ...change, madeWith: session };
      latestChoice.current = next;
      const clinic = selectActive(session, next, shown.current, onSetupPath).currentClinic;
      if (clinic) activate(clinic.id);
      setChoice(next);
    },
    [activate, onSetupPath, session]
  );
  const setWorkspace = useCallback((next: Workspace) => pick({ workspace: next }), [pick]);
  const setCurrentClinic = useCallback((next: Clinic | null) => pick({ clinic: next ?? undefined }), [pick]);

  const reload = useCallback(async () => {
    void mutate();
    // The same request, so it travels once.
    await getJsonNow(SESSION_URL).catch(() => undefined);
  }, [mutate]);

  const errorMessage = error && session === undefined ? requestErrorMessage(error, t) : null;
  const value = useMemo(
    () => ({
      user,
      workspace,
      workspaces,
      currentClinic,
      clinics,
      openableClinics,
      access,
      loading,
      error: errorMessage,
      setWorkspace,
      setCurrentClinic,
      refreshWorkspaces: reload,
      refreshClinics: reload,
      refreshUser: reload,
      signOut,
    }),
    [user, workspace, workspaces, currentClinic, clinics, openableClinics, access, loading, errorMessage, setWorkspace, setCurrentClinic, reload]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export const useWorkspace = () => useContext(WorkspaceContext);

/** What to show, in this order: what was just picked, what the server uses, what was on screen, what was stored. */
function selectActive(
  session: WorkspaceSession | null | undefined,
  choice: Choice,
  shown: Shown,
  onSetupPath: boolean
) {
  const picked = session && choice.madeWith === session ? choice : {};
  const workspaces = withRow(session?.workspaces ?? [], picked.workspace).filter((row) => !isHiddenWorkspace(row));
  const workspace = chooseWorkspace(
    workspaces,
    [picked.workspace?.id, session?.access?.workspaceId, shown.workspaceId, storedWorkspaceId()],
    onSetupPath
  );
  const everyClinic = withRow(session?.clinics ?? [], picked.clinic);
  const clinics = everyClinic.filter((row) => row.workspace_id === workspace?.id);
  // A workspace that is not finished only opens in its setup
  const openable = workspaces.filter((row) => row.id === workspace?.id || isActiveWorkspace(row)).map(({ id }) => id);
  const openableClinics = everyClinic.filter((row) => openable.includes(row.workspace_id));
  const currentClinic = chooseClinic(clinics, [
    picked.clinic?.id,
    session?.access?.clinicId,
    shown.clinicId,
    storedClinicId(),
  ]);
  return { workspaces, workspace, clinics, openableClinics, currentClinic };
}

/** The rows with one that was just created or changed on screen. */
function withRow<T extends { id: string }>(rows: T[], row: T | undefined): T[] {
  if (!row) return rows;
  return rows.some((known) => known.id === row.id) ? rows.map((known) => (known.id === row.id ? row : known)) : [...rows, row];
}

/** Leaves the session here and in the server, and loads the login page anew so nothing stays in memory. */
async function signOut() {
  await closeSession().catch(() => null);
  try {
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if (name.startsWith('sb-')) document.cookie = `${name}=; path=/; max-age=0; samesite=lax`;
    }
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    // A private window can forbid it, and then there is nothing stored.
  }
  window.location.href = '/auth/login';
}

/** When the session ends or passes to somebody else, here or in another tab, nothing of the person can stay. */
function useSignedOutCleanup(session: WorkspaceSession | null | undefined, pathname: string) {
  const lastUserId = useRef<string>();
  useEffect(() => {
    if (session === undefined) return;
    setSignedIn(session !== null);
    const previous = lastUserId.current;
    if (session === null) {
      if (!previous || !isAppPath(pathname)) return;
      // An expired session goes back to the same page. After signing out, the next person starts from the panel.
      window.location.assign(signedOutOnPurpose() ? '/auth/login' : withRedirect('/auth/login', pathname));
      return;
    }
    lastUserId.current = session.user.id;
    // Each screen keeps what it loaded, so the whole page is loaded again.
    if (previous && previous !== session.user.id) window.location.reload();
  }, [session, pathname]);
}
