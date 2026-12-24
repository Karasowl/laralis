'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowLeft, Megaphone } from 'lucide-react'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { LoadProblem } from '@/components/settings/LoadProblem'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/EmptyState'
import { useCurrentClinic } from '@/hooks/use-current-clinic'
import { usePermissions } from '@/hooks/use-permissions'
import { cn } from '@/lib/utils'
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

/** Platforms where the clinic advertises, and the campaigns of each one. */
export default function MarketingSettingsClient() {
  const t = useTranslations('settings.marketing')
  const { currentClinic } = useCurrentClinic()
  const { can } = usePermissions()
  const clinicId = currentClinic?.id

  const [platforms, setPlatforms] = useState<Platform[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<{ status?: number } | null>(null)
  const [editing, setEditing] = useState<Editing>({ kind: 'platform', id: null, name: '' })
  const [formOpen, setFormOpen] = useState(false)
  const [deleting, setDeleting] = useState<Editing | null>(null)
  const shownPlatform = useRef(selectedId)
  shownPlatform.current = selectedId
  const selected = platforms?.find((platform) => platform.id === selectedId)

  const read = useCallback(
    async <T,>(url: string): Promise<T[] | null> => {
      try {
        const response = await fetch(`${url}clinicId=${clinicId}`, { cache: 'no-store' })
        setLoadFailure(response.ok ? null : { status: response.status })
        return response.ok ? (await response.json()).data : null
      } catch {
        setLoadFailure({})
        return null
      }
    },
    [clinicId]
  )

  const loadPlatforms = useCallback(async () => {
    if (clinicId) setPlatforms(await read<Platform>(`${URLS.platform}?`))
  }, [clinicId, read])

  const loadCampaigns = useCallback(async () => {
    if (!clinicId || !selectedId) return
    const list = await read<Campaign>(`${URLS.campaign}?platformId=${selectedId}&includeArchived=true&`)
    // A slow answer must not replace the campaigns of the platform chosen after it.
    if (shownPlatform.current === selectedId) setCampaigns(list)
  }, [clinicId, read, selectedId])

  useEffect(() => {
    void loadPlatforms()
  }, [loadPlatforms])

  useEffect(() => {
    setCampaigns(null)
    void loadCampaigns()
  }, [loadCampaigns])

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
      await (kind === 'platform' ? loadPlatforms() : loadCampaigns())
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

  const save = (name: string) => {
    const { kind, id } = editing
    if (kind === 'platform') {
      return send(kind, id ? 'PUT' : 'POST', id, { display_name: name }, t(id ? 'saved' : 'platformCreated'))
    }
    return send(kind, id ? 'PATCH' : 'POST', id, id ? { name } : { name, platform_id: selectedId }, t(id ? 'saved' : 'campaignCreated'))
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
    const deleted = await send(kind, 'DELETE', id, null, t(kind === 'platform' ? 'platformDeleted' : 'campaignDeleted'))
    if (deleted && id === selectedId) setSelectedId(null)
    setDeleting(null)
  }

  const canCreate = can('campaigns.create')
  const canEdit = can('campaigns.edit')
  const canDelete = can('campaigns.delete')

  if (loadFailure) {
    const retry = () => Promise.all([loadPlatforms(), loadCampaigns()])
    return <LoadProblem status={loadFailure.status} message={t('errors.load')} onRetry={retry} />
  }

  return (
    <div className="space-y-4">
      {/* On a phone the campaigns replace the platforms. */}
      {selectedId && (
        <Button variant="ghost" onClick={() => setSelectedId(null)} className="px-3 lg:hidden">
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />
          {t('allPlatforms')}
        </Button>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className={cn('lg:col-span-1', selectedId && 'hidden lg:block')}>
          <PlatformList
            platforms={platforms}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onAdd={canCreate ? () => openForm({ kind: 'platform', id: null, name: '' }) : undefined}
            onEdit={
              canEdit ? ({ id, display_name: name }) => openForm({ kind: 'platform', id, name }) : undefined
            }
            onDelete={canDelete ? ({ id, display_name: name }) => setDeleting({ kind: 'platform', id, name }) : undefined}
          />
        </div>

        <div className={cn('lg:col-span-2', !selectedId && 'hidden lg:block')}>
          {selected ? (
            <CampaignList
              key={selected.id}
              platformName={selected.display_name}
              campaigns={campaigns}
              onAdd={canCreate ? () => openForm({ kind: 'campaign', id: null, name: '' }) : undefined}
              onEdit={canEdit ? ({ id, name }) => openForm({ kind: 'campaign', id, name }) : undefined}
              onArchive={canEdit ? archive : undefined}
              onDelete={canDelete ? ({ id, name }) => setDeleting({ kind: 'campaign', id, name }) : undefined}
            />
          ) : (
            <Card className="p-12">
              <EmptyState
                icon={<Megaphone className="h-12 w-12" />}
                title={t('selectPlatform')}
                description={t('selectPlatformDescription')}
              />
            </Card>
          )}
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
