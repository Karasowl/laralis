import { SESSION_URL } from '@/lib/api/browser'

/**
 * Where the browser keeps the workspace and the clinic that the person chose.
 *
 * The clinicId cookie is the one that counts: the server answers with the data of that clinic when a
 * request does not name one. All the tabs share it and it is for the one in use, so each tab also remembers
 * its own. Everything here can fail in a private window, and then there is no choice.
 */

const YEAR_IN_SECONDS = 31536000
const WORKSPACE_KEY = 'selectedWorkspaceId'
const CLINIC_KEY = 'selectedClinicId'

function readCookie(name: string): string | undefined {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`))
  return match ? decodeURIComponent(match[1]) : undefined
}

function quietly<T>(action: () => T): T | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    return action()
  } catch {
    return undefined
  }
}

export function storedClinicId(): string | undefined {
  return quietly(() => readCookie('clinicId') ?? localStorage.getItem(CLINIC_KEY) ?? undefined)
}

export function storedWorkspaceId(): string | undefined {
  return quietly(() => readCookie('workspaceId') ?? localStorage.getItem(WORKSPACE_KEY) ?? undefined)
}

/** Returns false when the cookie belongs to the server and the browser cannot change it. */
export function storeClinicId(clinicId: string): boolean {
  quietly(() => sessionStorage.setItem(CLINIC_KEY, clinicId))
  quietly(() => localStorage.setItem(CLINIC_KEY, clinicId))
  return storeCookie(clinicId)
}

function storeCookie(clinicId: string): boolean {
  quietly(() => {
    document.cookie = `clinicId=${clinicId}; path=/; max-age=${YEAR_IN_SECONDS}; samesite=lax`
  })
  return quietly(() => readCookie('clinicId')) === clinicId
}

/** The clinic of this tab. It is still there when the page loads again. */
const tabClinicId = () => quietly(() => sessionStorage.getItem(CLINIC_KEY) ?? undefined)
const isInUse = () => document.hasFocus()

/**
 * The clinic that a request of this tab has to name, because the cookie has another one. The session is
 * how the tab in use learns that the server chose another, for example after creating a clinic.
 */
export function clinicToName(path: string): string | undefined {
  const clinicId = tabClinicId()
  if (!clinicId || clinicId === quietly(() => readCookie('clinicId'))) return undefined
  return path === SESSION_URL && isInUse() ? undefined : clinicId
}

/** Another tab that opens a clinic takes the cookie, also when the person is already in this one. */
export function keepCookieInUse(): () => void {
  const onStorage = ({ key }: StorageEvent) => {
    const clinicId = tabClinicId()
    // Without telling the others, so two windows never take turns forever
    if (key === CLINIC_KEY && clinicId && isInUse()) storeCookie(clinicId)
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

export function storeWorkspaceId(workspaceId: string) {
  quietly(() => localStorage.setItem(WORKSPACE_KEY, workspaceId))
}

// The names are a hint that the header shows while the session loads.
const WORKSPACE_NAME_KEY = 'selectedWorkspaceName'
const CLINIC_NAME_KEY = 'selectedClinicName'

export interface OpenedClinic {
  id: string
  workspace_id: string
  name: string
}

/** Also for the next time that the page loads, so its header does not begin with the name of another one. */
export function storeOpenedClinic(clinic: OpenedClinic, workspaceName: string | undefined) {
  storeWorkspaceId(clinic.workspace_id)
  storeClinicId(clinic.id)
  quietly(() => {
    localStorage.setItem(CLINIC_NAME_KEY, clinic.name)
    if (workspaceName) localStorage.setItem(WORKSPACE_NAME_KEY, workspaceName)
  })
}

/** The person is back in this tab, which shows this clinic. */
export function takeCookie(shown: OpenedClinic, workspaceName: string | undefined) {
  const clinicId = tabClinicId() ?? shown.id
  if (clinicId === shown.id) storeOpenedClinic(shown, workspaceName)
  // It is about to load again in another one
  else storeCookie(clinicId)
}

export function forgetStoredSelection() {
  quietly(() => {
    for (const key of [WORKSPACE_KEY, CLINIC_KEY, WORKSPACE_NAME_KEY, CLINIC_NAME_KEY]) {
      localStorage.removeItem(key)
    }
    sessionStorage.removeItem(CLINIC_KEY)
  })
  quietly(() => {
    document.cookie = 'workspaceId=; path=/; max-age=0'
    document.cookie = 'clinicId=; path=/; max-age=0'
  })
}
