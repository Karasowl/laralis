'use client'

/** Backups of the clinic: create, download, restore and delete. */
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, FileArchive, Info, Loader2, Plus, Shield } from 'lucide-react'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useSnapshots, type SnapshotListItem } from '@/hooks/use-snapshots'
import { SnapshotCard, useSnapshotDate } from './SnapshotCard'

type Pending = { action: 'delete' | 'restore'; snapshot: SnapshotListItem }

export function SnapshotsClient() {
  const t = useTranslations('snapshots')
  const describeDate = useSnapshotDate()
  const {
    clinicName,
    snapshots,
    canManage,
    loading,
    loadFailed,
    creating,
    refresh,
    createSnapshot,
    deleteSnapshot,
    restoreSnapshot,
    downloadSnapshot,
  } = useSnapshots()
  const [pending, setPending] = useState<Pending | null>(null)
  // The dialog keeps its text while it fades out.
  const [shown, setShown] = useState<Pending | null>(null)

  const ask = (next: Pending) => {
    setShown(next)
    setPending(next)
  }

  const confirm = async () => {
    if (!pending) return
    const run = pending.action === 'delete' ? deleteSnapshot : restoreSnapshot
    await run(pending.snapshot.id)
    setPending(null)
  }

  const createButton = (label: string) => (
    <Button onClick={createSnapshot} disabled={creating} className="shrink-0">
      {creating ? (
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
      ) : (
        <Plus className="mr-2 h-4 w-4" aria-hidden />
      )}
      {creating ? t('actions.creating') : label}
    </Button>
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="mb-2 text-2xl font-semibold text-foreground">{t('title')}</h2>
          <p className="text-muted-foreground">{t('description')}</p>
        </div>
        {canManage && createButton(t('actions.create'))}
      </div>

      <Card className="border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-900/20">
        <div className="flex items-start gap-3">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden />
          <div className="flex-1 text-sm">
            <p className="mb-1 font-medium text-blue-900 dark:text-blue-100">{t('info.title')}</p>
            <ul className="space-y-1 text-blue-700 dark:text-blue-300">
              <li>{t('info.point1')}</li>
              <li>{t('info.point2')}</li>
              <li>{t('info.point3')}</li>
            </ul>
          </div>
        </div>
      </Card>

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((item) => (
            <Card key={item} className="p-4">
              <Skeleton className="mb-3 h-4 w-48" />
              <Skeleton className="h-3 w-32" />
            </Card>
          ))}
        </div>
      )}

      {loadFailed && (
        <Card className="p-8 text-center">
          <AlertTriangle className="mx-auto mb-3 h-6 w-6 text-destructive" aria-hidden />
          <p className="mb-4 text-foreground">{t('errors.fetchFailed')}</p>
          <Button variant="outline" onClick={refresh}>
            {t('actions.retry')}
          </Button>
        </Card>
      )}

      {!loading && !loadFailed && snapshots.length === 0 && (
        <Card className="p-8 text-center sm:p-12">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <FileArchive className="h-6 w-6 text-muted-foreground" aria-hidden />
          </div>
          <h3 className="mb-2 text-lg font-medium text-foreground">{t('empty.title')}</h3>
          <p className="mx-auto mb-6 max-w-sm text-muted-foreground">{t('empty.description')}</p>
          {canManage && createButton(t('actions.createFirst'))}
        </Card>
      )}

      {snapshots.length > 0 && (
        <div className="space-y-3">
          {snapshots.map((snapshot) => (
            <SnapshotCard
              key={snapshot.id}
              snapshot={snapshot}
              canManage={canManage}
              onDownload={() => downloadSnapshot(snapshot.id)}
              onDelete={() => ask({ action: 'delete', snapshot })}
              onRestore={() => ask({ action: 'restore', snapshot })}
            />
          ))}
        </div>
      )}

      {!loading && !loadFailed && !canManage && (
        <Card className="border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-900/20">
          <div className="flex items-start gap-3">
            <Shield className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
            <p className="text-sm text-amber-800 dark:text-amber-200">{t('ownerOnly')}</p>
          </div>
        </Card>
      )}

      {shown && (
        <DangerConfirmDialog
          open={pending !== null}
          onOpenChange={(open) => !open && setPending(null)}
          title={t(`dialogs.${shown.action}.title`, { date: describeDate(shown.snapshot.createdAt) })}
          confirmText={t(shown.action === 'delete' ? 'actions.confirmDelete' : 'actions.confirmRestore')}
          onConfirm={confirm}
        >
          <p>
            {t(`dialogs.${shown.action}.description`, {
              clinic: clinicName,
              date: describeDate(shown.snapshot.createdAt),
            })}
          </p>
          {shown.action === 'restore' && (
            <>
              <p>{t('dialogs.restore.keeps')}</p>
              <p className="font-medium text-foreground">{t('dialogs.restore.warning')}</p>
            </>
          )}
        </DangerConfirmDialog>
      )}
    </div>
  )
}
