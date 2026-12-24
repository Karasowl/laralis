'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { RestoreResult, SnapshotStats } from '@/lib/snapshots/types'
import { useCurrentClinic } from './use-current-clinic'

export interface SnapshotListItem {
  id: string
  createdAt: string
  type: 'manual' | 'scheduled' | 'pre-restore'
  compressedSizeBytes: number | null
  recordCounts: Record<string, number>
  schemaVersion: number
}

type SnapshotList = { snapshots: SnapshotListItem[]; canManage: boolean }

class RequestError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number
  ) {
    super(code)
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new RequestError(body?.code ?? 'FAILED', response.status)
  return body as T
}

const total = (counts: Record<string, number> = {}) => Object.values(counts).reduce((sum, count) => sum + count, 0)

/** What the person has to know after restoring, and its text. */
const WARNINGS = {
  RECIPES_NOT_IN_BACKUP: 'recipesNotInBackup',
  OLD_BACKUP_INCOMPLETE: 'oldBackupIncomplete',
  ADDRESS_IN_USE: 'addressInUse',
}

// The API answers these codes. Any other failure gets the general explanation.
const KNOWN_REASONS = new Set(['OWNER_ONLY', 'FILE_MISSING', 'CHECKSUM_MISMATCH', 'INVALID_SNAPSHOT'])

/** Backups of the clinic on screen. */
export function useSnapshots() {
  const t = useTranslations('snapshots')
  const { currentClinic } = useCurrentClinic()
  const clinicId = currentClinic?.id ?? null
  const shownClinic = useRef(clinicId)
  shownClinic.current = clinicId

  const [list, setList] = useState<SnapshotList | null>(null)
  const [loadFailure, setLoadFailure] = useState<{ status?: number } | null>(null)
  const [creating, setCreating] = useState(false)

  const notifyFailure = useCallback(
    (title: string, error: unknown) => {
      const code = error instanceof RequestError && KNOWN_REASONS.has(error.code) ? error.code : 'FAILED'
      toast.error(title, { description: t(`errors.reasons.${code}`) })
    },
    [t]
  )

  const url = useCallback((path = '') => `/api/snapshots${path}?clinicId=${clinicId}`, [clinicId])

  const refresh = useCallback(async () => {
    if (!clinicId) return
    try {
      const next = await request<SnapshotList>(url())
      if (shownClinic.current !== clinicId) return
      setList(next)
      setLoadFailure(null)
    } catch (error) {
      if (shownClinic.current !== clinicId) return
      setLoadFailure({ status: error instanceof RequestError ? error.status : undefined })
    }
  }, [clinicId, url])

  useEffect(() => {
    setList(null)
    void refresh()
  }, [refresh])

  const createSnapshot = useCallback(async () => {
    setCreating(true)
    try {
      const { stats } = await request<{ stats: SnapshotStats }>(url(), { method: 'POST' })
      toast.success(t('createSuccess'), { description: t('createSuccessDesc', { records: stats.totalRecords }) })
      await refresh()
    } catch (error) {
      notifyFailure(t('errors.createFailed'), error)
    } finally {
      setCreating(false)
    }
  }, [notifyFailure, refresh, t, url])

  const deleteSnapshot = useCallback(
    async (id: string) => {
      try {
        await request(url(`/${id}`), { method: 'DELETE' })
        toast.success(t('deleteSuccess'))
      } catch (error) {
        notifyFailure(t('errors.deleteFailed'), error)
      }
      await refresh()
    },
    [notifyFailure, refresh, t, url]
  )

  const restoreSnapshot = useCallback(
    async (id: string) => {
      try {
        const result = await request<RestoreResult>(url(`/${id}/restore`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'replace', createBackupFirst: true }),
        })
        toast.success(t('restoreSuccess'), {
          description: t('restoreSuccessDesc', {
            records: total(result.restoredRecords),
            removed: total(result.removedRecords),
          }),
          duration: 10_000,
        })
        for (const [warning, text] of Object.entries(WARNINGS)) {
          if (result.warnings?.includes(warning)) toast.warning(t(text), { duration: 15_000 })
        }
      } catch (error) {
        notifyFailure(t('errors.restoreFailed'), error)
      }
      await refresh()
    },
    [notifyFailure, refresh, t, url]
  )

  const downloadSnapshot = useCallback(
    async (id: string) => {
      try {
        const response = await fetch(url(`/${id}`))
        if (!response.ok) throw new RequestError((await response.json().catch(() => null))?.code ?? 'FAILED', response.status)
        const href = URL.createObjectURL(await response.blob())
        const link = document.createElement('a')
        link.href = href
        link.download = /filename="(.+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? `${id}.json.gz`
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(href)
        toast.success(t('downloadSuccess'))
      } catch (error) {
        notifyFailure(t('errors.downloadFailed'), error)
      }
    },
    [notifyFailure, t, url]
  )

  return {
    clinicName: currentClinic?.name ?? '',
    snapshots: list?.snapshots ?? [],
    canManage: list?.canManage ?? false,
    loading: !list && !loadFailure,
    loadFailure: list ? null : loadFailure,
    creating,
    refresh,
    createSnapshot,
    deleteSnapshot,
    restoreSnapshot,
    downloadSnapshot,
  }
}
