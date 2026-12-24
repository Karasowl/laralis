/**
 * Where the browser keeps the workspace and the clinic that the person chose.
 *
 * The clinicId cookie is the one that counts: the server answers with the data of that clinic when a
 * request does not name one. Everything here can fail in a private window, and then there is no choice.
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
  quietly(() => localStorage.setItem(CLINIC_KEY, clinicId))
  quietly(() => {
    document.cookie = `clinicId=${clinicId}; path=/; max-age=${YEAR_IN_SECONDS}; samesite=lax`
  })
  return quietly(() => readCookie('clinicId')) === clinicId
}

export function storeWorkspaceId(workspaceId: string) {
  quietly(() => localStorage.setItem(WORKSPACE_KEY, workspaceId))
}

/** The names are a hint that the header shows while the session loads. */
export function forgetStoredSelection() {
  quietly(() => {
    for (const key of [WORKSPACE_KEY, CLINIC_KEY, 'selectedWorkspaceName', 'selectedClinicName']) {
      localStorage.removeItem(key)
    }
  })
  quietly(() => {
    document.cookie = 'workspaceId=; path=/; max-age=0'
    document.cookie = 'clinicId=; path=/; max-age=0'
  })
}
