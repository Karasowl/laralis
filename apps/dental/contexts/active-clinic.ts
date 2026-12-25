import { SESSION_URL } from '@/lib/api/browser'

/**
 * Where the browser keeps the workspace and the clinic that the person chose.
 *
 * Each tab remembers its own clinic and says it in every request, so two tabs can work in two of them. All
 * of them share the clinicId cookie. It has the clinic of the tab in use, and it counts for who has not
 * chosen yet, such as a tab that has just opened. Everything here can fail in a private window, and then
 * there is no choice.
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
  storeInTab(clinicId)
  quietly(() => localStorage.setItem(CLINIC_KEY, clinicId))
  return storeCookie(clinicId)
}

/** The clinic that this tab opens in. When it loads behind, the cookie stays with the tab in use. */
export function storeFirstClinicId(clinicId: string) {
  const inCookie = quietly(() => readCookie('clinicId'))
  if (inCookie && inCookie !== clinicId && !isInUse()) storeInTab(clinicId)
  else storeClinicId(clinicId)
}

function storeCookie(clinicId: string): boolean {
  writeCookie('clinicId', clinicId)
  return quietly(() => readCookie('clinicId')) === clinicId
}

const writeCookie = (name: string, value: string) =>
  quietly(() => {
    document.cookie = `${name}=${value}; path=/; max-age=${YEAR_IN_SECONDS}; samesite=lax`
  })

/** Deleting a workspace clears this cookie, and without it the server opens the initial setup instead of a page. */
export const storeWorkspaceCookie = (workspaceId: string) => writeCookie('workspaceId', workspaceId)

/** The clinic of this tab. It is still there when the page loads again. */
export const tabClinicId = () => quietly(() => sessionStorage.getItem(CLINIC_KEY) ?? undefined)
const storeInTab = (clinicId: string) => quietly(() => sessionStorage.setItem(CLINIC_KEY, clinicId))
const isInUse = () => document.hasFocus()

/** The clinic that a request of this tab names. The page asks for the session before anybody can name it. */
export const clinicToName = (path: string) => (path === SESSION_URL ? undefined : tabClinicId())

// Choosing one, creating a workspace, and going on with its setup
const OPENS_A_CLINIC = /^\/api\/(clinics|workspaces(\/[^/]+\/lifecycle)?)$/

/**
 * What is done in this tab can make the server open another clinic, and then it is the one of the tab. The
 * person may have chosen one more while the request travelled, and in that case it is the one that counts.
 */
export async function followOpenedClinic(path: string, body: unknown, answer: Response, previous?: string) {
  if (!OPENS_A_CLINIC.test(path)) return
  const opened = await openedClinicId(body, answer)
  if (opened && tabClinicId() === previous) storeInTab(opened)
}

async function openedClinicId(body: unknown, answer: Response): Promise<string | undefined> {
  try {
    return JSON.parse(String(body)).clinicId ?? (await answer.clone().json()).clinic?.id
  } catch {
    return undefined
  }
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
