import { useCallback, useEffect, useRef } from 'react'
import { SESSION_URL, expireAnswers, sendJson } from '@/lib/api/browser'
import { clearScreen, useBrowserLayoutEffect } from '@/lib/api/browser-cache'
import {
  keepCookieInUse,
  storeClinicId,
  storeFirstClinicId,
  storeWorkspaceId,
  storedClinicId,
  takeCookie,
} from './active-clinic'
import type { Clinic, Workspace } from './workspace-selection'

/**
 * Keeps the browser and the server working with the clinic that this tab shows.
 *
 * Returns the function that makes a clinic the active one. It is called before showing its name, so
 * the data of the previous clinic is never under it.
 */
export function useActiveClinic({
  workspace,
  currentClinic,
  serverClinicId,
}: {
  workspace: Workspace | null
  currentClinic: Clinic | null
  /** The clinic that the server used for its last answer. */
  serverClinicId?: string
}) {
  const workspaceId = workspace?.id
  const clinicId = currentClinic?.id
  const last = useRef<string>()

  useEffect(() => {
    if (workspaceId) storeWorkspaceId(workspaceId)
  }, [workspaceId])

  const activate = useCallback((id: string) => {
    if (last.current === id) return
    last.current = id
    void changeClinic(id, () => last.current === id)
  }, [])

  // The first clinic, and the ones that change because of an answer of the server.
  useBrowserLayoutEffect(() => {
    if (!clinicId) return
    if (last.current !== undefined || serverClinicId !== clinicId) {
      activate(clinicId)
      return
    }
    last.current = clinicId
    storeFirstClinicId(clinicId)
  }, [activate, clinicId, serverClinicId])

  // Two tabs can show two clinics and share the cookie. The one in use decides.
  useEffect(keepCookieInUse, [])
  const workspaceName = workspace?.name
  useEffect(() => {
    if (!currentClinic) return
    const claim = () => {
      if (document.visibilityState === 'visible') takeCookie(currentClinic, workspaceName)
    }
    window.addEventListener('focus', claim)
    document.addEventListener('visibilitychange', claim)
    return () => {
      window.removeEventListener('focus', claim)
      document.removeEventListener('visibilitychange', claim)
    }
  }, [currentClinic, workspaceName])

  return activate
}

async function changeClinic(clinicId: string, isStillActive: () => boolean) {
  const isStored = storeClinicId(clinicId)
  expireAnswers()
  // Another tab may have taken the cookie meanwhile, and then this change would take it back.
  const chosen = chooseInServer(clinicId, () => isStillActive() && (!isStored || storedClinicId() === clinicId))
  if (!isStored) {
    await chosen
    if (!isStillActive()) return
    expireAnswers()
  }
  clearScreen(SESSION_URL)
}

let choosing: Promise<unknown> = Promise.resolve()

/**
 * The server keeps the workspace in a cookie of its own. Someone who has just finished the initial setup
 * may also have the one of the clinic closed to the browser, and this request is what changes it.
 * The changes go one after another, so the last one made is also the last to arrive, and the ones that
 * are no longer true when their turn comes are not sent.
 */
function chooseInServer(clinicId: string, isNeeded: () => boolean) {
  choosing = choosing
    .then(() => (isNeeded() ? sendJson('/api/clinics', { body: { clinicId } }) : undefined))
    .catch(() => undefined)
  return choosing
}
