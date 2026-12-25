'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { LoadProblem } from '@/components/settings/LoadProblem'
import { useCurrentClinic } from '@/hooks/use-current-clinic'
import { usePermissions } from '@/hooks/use-permissions'
import { CampaignList, type Campaign } from './CampaignList'
import { NameModal } from './NameModal'
import { PlatformList, type Platform } from './PlatformList'

type Kind = 'platform' | 'campaign'
type Editing = { kind: Kind; id: string | null; name: string }

const URLS: Record<Kind, string> = { platform: '/api/marketing/platforms', campaign: '/api/marketing/campaigns' }

interface Failure {
  code?: string
  campaigns?: number
  patients?: number
}

/** The campaigns of the clinic and, after them, the platforms where it advertises. */
export default function MarketingSettingsClient() {
  const t = useTranslations('settings.marketing')
  const { currentClinic } = useCurrentClinic()
  const { can } = usePermissions()
  const clinicId = currentClinic?.id

  const [platforms, setPlatforms] = useState<Platform[] | null>(null)
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<{ status?: number } | null>(null)
  const [editing, setEditing] = useState<Editing>({ kind: 'platform', id: null, name: '' })
  const [formOpen, setFormOpen] = useState(false)
  const [deleting, setDeleting] = useState<Editing | null>(null)
  const shownClinic = useRef(clinicId)
  shownClinic.current = clinicId

  const load = useCallback(async () => {
    if (!clinicId) return
    const read = async <T,>(url: string): Promise<{ rows?: T[]; failure?: { status?: number } }> => {
      try {
        const response = await fetch(`${url}clinicId=${clinicId}`, { cache: 'no-store' })
        return response.ok ? { rows: (await response.json()).data } : { failure: { status: response.status } }
      } catch {
        return { failure: {} }
      }
    }
    const [platformsRead, campaignsRead] = await Promise.all([
      read<Platform>(`${URLS.platform}?`),
      read<Campaign>(`${URLS.campaign}?includeArchived=true&`),
    ])
    // A slow answer must not replace the lists of the clinic chosen after it.
    if (shownClinic.current !== clinicId) return
    setLoadFailure(platformsRead.failure ?? campaignsRead.failure ?? null)
    setPlatforms(platformsRead.rows ?? null)
    setCampaigns(campaignsRead.rows ?? null)
  }, [clinicId])

  useEffect(() => {
    setPlatforms(null)
    setCampaigns(null)
    void load()
  }, [load])

  const explain = (status: number, { code, campaigns: campaignCount, patients: patientCount }: Failure) => {
    if (code === 'CAMPAIGN_HAS_PATIENTS') return t('errors.campaignHasPatients', { count: patientCount ?? 1 })
    if (code === 'PLATFORM_IN_USE') {
      return campaignCount
        ? t('errors.platformHasCampaigns', { count: campaignCount })
        : t('errors.platformHasPatients', { count: patientCount ?? 1 })
    }
    if (code === 'NAME_TAKEN') return t('errors.nameTaken')
    return t(status === 403 ? 'errors.notAllowed' : 'errors.failed')
  }

  /** Sends a change. Explains what went wrong and says whether it was stored. */
  const send = async (kind: Kind, method: string, id: string | null, body: object | null, success: string) => {
    try {
      const response = await fetch(id ? `${URLS[kind]}/${id}` : URLS[kind], {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify({ ...body, clinic_id: clinicId }) : undefined,
      })
      if (!response.ok) {
        const failure: Failure = await response.json().catch(() => ({}))
        toast.error(explain(response.status, failure))
        return false
      }
      toast.success(success)
      // The campaigns say the name of their platform, so both lists are read again.
      await load()
      return true
    } catch {
      toast.error(t('errors.failed'))
      return false
    }
  }

  const openForm = (next: Editing) => {
    setEditing(next)
    setFormOpen(true)
  }

  const save = (name: string, platformId: string) => {
    const { kind, id } = editing
    if (kind === 'platform') {
      return send(kind, id ? 'PUT' : 'POST', id, { display_name: name }, t(id ? 'saved' : 'platformCreated'))
    }
    return send(kind, id ? 'PATCH' : 'POST', id, id ? { name } : { name, platform_id: platformId }, t(id ? 'saved' : 'campaignCreated'))
  }

  const archive = (campaign: Campaign) =>
    send(
      'campaign',
      'PATCH',
      campaign.id,
      { archived_at: campaign.is_archived ? null : new Date().toISOString() },
      t(campaign.is_archived ? 'campaignBack' : 'campaignPutAway')
    )

  const remove = async () => {
    if (!deleting) return
    const { kind, id } = deleting
    await send(kind, 'DELETE', id, null, t(kind === 'platform' ? 'platformDeleted' : 'campaignDeleted'))
    setDeleting(null)
  }

  const canCreate = can('campaigns.create')
  const canEdit = can('campaigns.edit')
  const canDelete = can('campaigns.delete')

  if (loadFailure) {
    return <LoadProblem status={loadFailure.status} message={t('errors.load')} onRetry={load} />
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <CampaignList
            campaigns={campaigns}
            platforms={platforms ?? []}
            onAdd={canCreate && platforms?.length ? () => openForm({ kind: 'campaign', id: null, name: '' }) : undefined}
            onEdit={canEdit ? ({ id, name }) => openForm({ kind: 'campaign', id, name }) : undefined}
            onArchive={canEdit ? archive : undefined}
            onDelete={canDelete ? ({ id, name }) => setDeleting({ kind: 'campaign', id, name }) : undefined}
          />
        </div>

        <div className="min-w-0">
          <PlatformList
            platforms={platforms}
            onAdd={canCreate ? () => openForm({ kind: 'platform', id: null, name: '' }) : undefined}
            onEdit={
              canEdit ? ({ id, display_name: name }) => openForm({ kind: 'platform', id, name }) : undefined
            }
            onDelete={canDelete ? ({ id, display_name: name }) => setDeleting({ kind: 'platform', id, name }) : undefined}
          />
        </div>
      </div>

      <NameModal
        open={formOpen}
        onOpenChange={setFormOpen}
        title={t(
          editing.kind === 'platform'
            ? editing.id ? 'editPlatform' : 'addPlatform'
            : editing.id ? 'editCampaign' : 'addCampaign'
        )}
        label={t(editing.kind === 'platform' ? 'platformName' : 'campaignName')}
        placeholder={t(editing.kind === 'platform' ? 'platformNamePlaceholder' : 'campaignNamePlaceholder')}
        initialName={editing.name}
        platforms={editing.kind === 'campaign' && !editing.id ? platforms ?? [] : undefined}
        onSave={save}
      />

      {deleting && (
        <DangerConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title={t('deleteTitle', { name: deleting.name })}
          confirmText={t(deleting.kind === 'platform' ? 'deletePlatform' : 'deleteCampaign')}
          onConfirm={remove}
        >
          <p>{t(deleting.kind === 'platform' ? 'deletePlatformWarning' : 'deleteCampaignWarning')}</p>
        </DangerConfirmDialog>
      )}
    </div>
  )
}
