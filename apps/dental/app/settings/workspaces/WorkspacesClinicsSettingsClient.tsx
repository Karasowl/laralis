'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Building2, Loader2, Pencil, Plus, Trash } from 'lucide-react'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useWorkspace } from '@/contexts/workspace-context'
import { usePermissions } from '@/hooks/use-permissions'
import { cn } from '@/lib/utils'
import { ClinicFormModal, type Clinic, type ClinicFormValues } from './ClinicFormModal'

interface Workspace {
  id: string
  name: string
  slug: string
  owner_id?: string
}

type Deleting = { kind: 'clinic'; target: Clinic } | { kind: 'workspace'; target: Workspace }

class RequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code?: string
  ) {
    super(code ?? String(status))
  }
}

async function request<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new RequestError(response.status, payload?.code)
  return payload as T
}

export default function WorkspacesClinicsSettingsClient() {
  const t = useTranslations('settings.places')
  const { user, workspace: activeWorkspace, currentClinic, setCurrentClinic, refreshClinics } = useWorkspace()
  const { can } = usePermissions()
  const canEdit = can('settings.edit')

  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [clinics, setClinics] = useState<Clinic[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [opening, setOpening] = useState<string | null>(null)
  const [form, setForm] = useState<{ open: boolean; clinic: Clinic | null }>({ open: false, clinic: null })
  const [deleting, setDeleting] = useState<Deleting | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const selected = workspaces?.find((workspace) => workspace.id === selectedId) ?? null

  const notifyFailure = useCallback(
    (error: unknown, fallback: string) => {
      const { status, code } = error instanceof RequestError ? error : { status: 0, code: undefined }
      if (code === 'LAST_CLINIC' || code === 'LAST_WORKSPACE') toast.error(t(`errors.${code}`))
      else toast.error(status === 403 ? t('errors.notAllowed') : fallback)
    },
    [t]
  )

  const loadClinics = useCallback(async (workspaceId: string) => {
    const { data } = await request<{ data: Clinic[] }>(`/api/workspaces/${workspaceId}/clinics`)
    setClinics(data)
    return data
  }, [])

  const load = useCallback(
    async (preferredId?: string) => {
      setLoadFailed(false)
      try {
        const list = await request<Workspace[]>('/api/workspaces?list=true')
        const next = list.find((workspace) => workspace.id === preferredId) ?? list[0]
        setWorkspaces(list)
        setSelectedId(next?.id ?? null)
        if (next) await loadClinics(next.id)
        else setClinics([])
      } catch {
        setLoadFailed(true)
      }
    },
    [loadClinics]
  )

  // Wait for the workspace that is open, so the screen does not start showing another one.
  const activeWorkspaceId = activeWorkspace?.id
  useEffect(() => {
    if (activeWorkspaceId) void load(activeWorkspaceId)
  }, [activeWorkspaceId, load])

  useEffect(() => {
    const section = window.location.hash.slice(1)
    if (section) document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const openClinic = async (clinic: Clinic) => {
    if (opening) return
    setOpening(clinic.id)
    try {
      await request('/api/clinics', 'POST', { clinicId: clinic.id })
      localStorage.setItem('selectedWorkspaceId', clinic.workspace_id)
      localStorage.setItem('selectedClinicId', clinic.id)
      // A full load: no screen may keep showing data of the previous clinic.
      window.location.reload()
    } catch (error) {
      notifyFailure(error, t('errors.open'))
      setOpening(null)
    }
  }

  const openWorkspace = async (workspace: Workspace) => {
    if (workspace.id === selectedId || opening) return
    setSelectedId(workspace.id)
    setClinics(null)
    try {
      // One without clinics is only shown, to be able to add the first one.
      const [first] = await loadClinics(workspace.id)
      if (first && workspace.id !== activeWorkspaceId) await openClinic(first)
    } catch {
      setLoadFailed(true)
    }
  }

  const saveClinic = async (values: ClinicFormValues) => {
    if (!selected) return
    const { clinic } = form
    try {
      if (clinic) await request(`/api/clinics/${clinic.id}`, 'PUT', values)
      else await request(`/api/workspaces/${selected.id}/clinics`, 'POST', values)
      toast.success(t(clinic ? 'clinicSaved' : 'clinicCreated'))
      setForm({ open: false, clinic })
      await loadClinics(selected.id)
      if (clinic && clinic.id === currentClinic?.id) setCurrentClinic({ ...currentClinic, ...values })
      else if (selected.id === activeWorkspaceId) await refreshClinics()
    } catch (error) {
      // The form stays open with what was written.
      notifyFailure(error, t('errors.saveClinic'))
    }
  }

  const askDeleteWorkspace = async (workspace: Workspace) => {
    try {
      const { data } = await request<{ data: Clinic[] }>(`/api/workspaces/${workspace.id}/clinics`)
      if (data.length > 0) {
        toast.error(t('errors.workspaceHasClinics', { count: data.length }))
        return
      }
      setDeleting({ kind: 'workspace', target: workspace })
      setDeleteOpen(true)
    } catch (error) {
      notifyFailure(error, t('errors.load'))
    }
  }

  const confirmDelete = async () => {
    if (!deleting || !selected) return
    const { kind, target } = deleting
    try {
      await request(kind === 'clinic' ? `/api/clinics/${target.id}` : `/api/workspaces/${target.id}`, 'DELETE')
    } catch (error) {
      setDeleteOpen(false)
      notifyFailure(error, t(kind === 'clinic' ? 'errors.deleteClinic' : 'errors.deleteWorkspace'))
      return
    }
    if (target.id === currentClinic?.id || target.id === activeWorkspaceId) {
      // What was open no longer exists: load everything again with what is left.
      window.location.reload()
      return
    }
    setDeleteOpen(false)
    toast.success(t(kind === 'clinic' ? 'clinicDeleted' : 'workspaceDeleted'))
    await load(kind === 'clinic' ? selected.id : activeWorkspaceId)
  }

  if (loadFailed) {
    return (
      <Card className="space-y-4 p-8 text-center">
        <p>{t('errors.load')}</p>
        <Button variant="outline" onClick={() => load(selectedId ?? activeWorkspaceId)}>
          {t('retry')}
        </Button>
      </Card>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <Card id="workspaces-section" className="space-y-4 p-4 sm:p-6">
        <div>
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 shrink-0 text-primary" aria-hidden />
            <h2 className="text-lg font-semibold">{t('workspaces')}</h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t('workspacesHint')}</p>
        </div>

        {!workspaces ? (
          <LoadingRows height="h-14" />
        ) : (
          <div className="space-y-2">
            {workspaces.map((workspace) => (
              <div
                key={workspace.id}
                className={cn('flex items-center gap-2 rounded border p-1 transition', workspace.id === selectedId && 'bg-muted')}
              >
                <button
                  type="button"
                  onClick={() => openWorkspace(workspace)}
                  aria-current={workspace.id === activeWorkspaceId}
                  className="min-h-11 min-w-0 flex-1 rounded p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="break-words font-medium">{workspace.name}</div>
                  <div className="break-all text-xs text-muted-foreground">{workspace.slug}</div>
                </button>
                {workspace.owner_id === user?.id && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => askDeleteWorkspace(workspace)}
                    aria-label={t('deleteNamed', { name: workspace.name })}
                    className="shrink-0 text-destructive hover:text-destructive"
                  >
                    <Trash className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card id="clinics-section" className="space-y-4 p-4 sm:p-6 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{t('clinics')}</h2>
            {selected && clinics && (
              <p className="break-words text-xs text-muted-foreground">
                {t('clinicsOf', { name: selected.name, count: clinics.length })}
              </p>
            )}
          </div>
          {canEdit && (
            <Button onClick={() => setForm({ open: true, clinic: null })} disabled={!selected} className="px-4">
              <Plus className="mr-2 h-4 w-4" aria-hidden />
              {t('createClinic')}
            </Button>
          )}
        </div>

        {!clinics ? (
          <LoadingRows height="h-20" />
        ) : clinics.length > 0 ? (
          <ul className="divide-y rounded border">
            {clinics.map((clinic) => {
              const isCurrent = clinic.id === currentClinic?.id
              const details = [clinic.address, clinic.phone, clinic.email].filter(Boolean)
              return (
                <li key={clinic.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words font-medium">{clinic.name}</span>
                      {isCurrent && <Badge variant="secondary">{t('current')}</Badge>}
                    </div>
                    <div className="space-y-1 break-words text-xs text-muted-foreground">
                      {details.length > 0 ? details.map((detail) => <div key={detail}>{detail}</div>) : t('noContact')}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {!isCurrent && (
                      <Button
                        variant="outline"
                        onClick={() => openClinic(clinic)}
                        disabled={opening !== null}
                        aria-label={t('useNamed', { name: clinic.name })}
                        className="px-4"
                      >
                        {opening === clinic.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                        <span>{t('use')}</span>
                      </Button>
                    )}
                    {canEdit && (
                      <>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => setForm({ open: true, clinic })}
                          aria-label={t('editNamed', { name: clinic.name })}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="destructive"
                          size="icon"
                          onClick={() => {
                            setDeleting({ kind: 'clinic', target: clinic })
                            setDeleteOpen(true)
                          }}
                          aria-label={t('deleteNamed', { name: clinic.name })}
                        >
                          <Trash className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="rounded border p-6 text-center text-sm text-muted-foreground">{t('noClinics')}</div>
        )}
      </Card>

      <ClinicFormModal
        open={form.open}
        onOpenChange={(open) => setForm({ ...form, open })}
        clinic={form.clinic}
        onSubmit={saveClinic}
      />

      {deleting && (
        <DangerConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title={t('deleteTitle', { name: deleting.target.name })}
          phrase={deleting.target.name}
          confirmText={t(deleting.kind === 'clinic' ? 'deleteClinic' : 'deleteWorkspace')}
          onConfirm={confirmDelete}
        >
          <p>{t(deleting.kind === 'clinic' ? 'deleteClinicWarning' : 'deleteWorkspaceWarning')}</p>
          <p className="font-medium text-foreground">{t('deleteIsFinal')}</p>
        </DangerConfirmDialog>
      )}
    </div>
  )
}

function LoadingRows({ height }: { height: string }) {
  return (
    <div className="space-y-2">
      {[1, 2, 3].map((row) => (
        <Skeleton key={row} className={height} />
      ))}
    </div>
  )
}
