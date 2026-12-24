import { useCallback, useEffect, useRef } from 'react'
import { SESSION_URL, expireAnswers, sendJson } from '@/lib/api/browser'
import { clearScreen, useBrowserLayoutEffect } from '@/lib/api/browser-cache'
import { storeClinicId, storeWorkspaceId } from './active-clinic'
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
    void changeClinic(id, storeClinicId(id))
  }, [])

  // The first clinic, and the ones that change because of an answer of the server.
  useBrowserLayoutEffect(() => {
    if (!clinicId) return
    if (last.current !== undefined || serverClinicId !== clinicId) {
      activate(clinicId)
      return
    }
    last.current = clinicId
    if (!storeClinicId(clinicId)) void chooseInServer(clinicId)
  }, [activate, clinicId, serverClinicId])

  // Two tabs can show two clinics and share the cookie. The one in use decides.
  useEffect(() => {
    if (!clinicId) return
    const claim = () => {
      if (document.visibilityState === 'visible') storeClinicId(clinicId)
    }
    window.addEventListener('focus', claim)
    document.addEventListener('visibilitychange', claim)
    return () => {
      window.removeEventListener('focus', claim)
      document.removeEventListener('visibilitychange', claim)
    }
  }, [clinicId])

  return activate
}

async function changeClinic(clinicId: string, stored: boolean) {
  expireAnswers()
  const chosen = chooseInServer(clinicId)
  if (!stored) {
    await chosen
    expireAnswers()
  }
  clearScreen(SESSION_URL)
}

/**
 * The server keeps the workspace in a cookie of its own. After the initial setup it keeps the clinic
 * that way too, and then the browser cannot change it until this request leaves it open.
 */
function chooseInServer(clinicId: string) {
  return sendJson('/api/clinics', { body: { clinicId } }).catch(() => undefined)
}
