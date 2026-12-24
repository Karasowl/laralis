import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { isActiveWorkspace, type AppUser, type Workspace } from './workspace-selection'

// Pages that anyone can read, or that a person without a workspace needs.
const OUTSIDE_THE_APP = ['/auth', '/test-auth', '/terms', '/privacy', '/book', '/invite', '/setup/cancel']
// The setup and the screens where each of its steps is filled in.
const SETUP_PATHS = ['/setup', '/onboarding', '/assets', '/fixed-costs', '/time', '/supplies', '/services', '/tariffs']

const isUnder = (path: string, prefixes: string[]) =>
  prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))

export const isAppPath = (path: string) => !isUnder(path, OUTSIDE_THE_APP)

/** Where a person without a finished workspace has to be instead of `path`, or null when it is fine. */
export function setupDestination(path: string, workspace: Workspace | null): string | null {
  if (!isAppPath(path)) return null
  if (!workspace) return isUnder(path, ['/onboarding']) ? null : '/onboarding'
  return isActiveWorkspace(workspace) || isUnder(path, SETUP_PATHS) ? null : '/setup/resume'
}

export function useWorkspaceRedirects({
  user,
  workspace,
  loading,
  pathname,
}: {
  user: AppUser | null
  workspace: Workspace | null
  loading: boolean
  pathname: string
}) {
  const router = useRouter()
  // Until the server answers, "without workspace" would only be a guess.
  const target = loading || !user ? null : setupDestination(pathname, workspace)

  useEffect(() => {
    if (target) router.replace(target)
  }, [target, pathname, router])
}
