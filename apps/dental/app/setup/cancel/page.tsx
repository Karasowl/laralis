'use client'

import { useEffect, useRef } from 'react'
import { Loading } from '@/components/ui/loading'
import { useAuth } from '@/hooks/use-auth'

type Workspace = { id: string; name?: string; status?: string; onboarding_completed?: boolean }
type Clinic = { id: string; name?: string; is_active?: boolean }

const isActive = (workspace: Workspace) =>
  (workspace.status || (workspace.onboarding_completed ? 'active' : 'draft')) === 'active'

async function getJson(url: string) {
  const response = await fetch(url, { credentials: 'include', cache: 'no-store' })
  if (!response.ok) throw new Error(`${response.status} ${url}`)
  return response.json()
}

/** Leaves selected a workspace that is already finished, instead of the one being abandoned. */
async function goBackTo(workspace: Workspace) {
  const maxAge = 60 * 60 * 24 * 30
  document.cookie = `workspaceId=${workspace.id}; path=/; max-age=${maxAge}`
  localStorage.setItem('selectedWorkspaceId', workspace.id)
  if (workspace.name) localStorage.setItem('selectedWorkspaceName', workspace.name)

  const clinics: Clinic[] = (await getJson(`/api/workspaces/${workspace.id}/clinics`))?.data ?? []
  const clinic = clinics.find((candidate) => candidate.is_active !== false) || clinics[0]
  if (!clinic) return

  document.cookie = `clinicId=${clinic.id}; path=/; max-age=${maxAge}`
  localStorage.setItem('selectedClinicId', clinic.id)
  if (clinic.name) localStorage.setItem('selectedClinicName', clinic.name)
  await fetch('/api/clinics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ clinicId: clinic.id }),
  })
}

/** Leaving the first run: whoever has a finished workspace goes back to it, and whoever does not signs out. */
export default function CancelSetupPage() {
  const { logout } = useAuth()
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true

    void (async () => {
      try {
        const workspaces: Workspace[] = await getJson('/api/workspaces?list=true')
        const selected = localStorage.getItem('selectedWorkspaceId')
        const finished = workspaces.filter(isActive)
        const target = finished.find((workspace) => workspace.id === selected) || finished[0]
        if (target) await goBackTo(target)
        else if (await logout()) return
      } catch (error) {
        console.error('[setup/cancel] Could not leave the first run', error)
      }
      window.location.replace('/')
    })()
  }, [logout])

  return <Loading fullscreen />
}
