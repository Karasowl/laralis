'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useWorkspace } from '@/contexts/workspace-context'
import { storedClinicId, tabClinicId } from '@/contexts/active-clinic'
import { ApiError, getJson, getJsonNow, requestErrorMessage, sendJson } from '@/lib/api/browser'
import { useBrowserLayoutEffect, useOnScreen } from '@/lib/api/browser-cache'

/**
 * Lists, creates, edits and deletes the rows of one endpoint, with the state of its dialogs.
 *
 * The list is shared with the other components that show the same one and stays in memory, so coming
 * back to a screen shows it at once. While a search or another page loads, the previous list stays.
 */

interface SwrCrudConfig<T> {
  endpoint: string
  entityName: string
  includeClinicId?: boolean
  searchParam?: string
  staticParams?: Record<string, string>
  transformData?: (data: any) => T
  /** SWR refresh interval in ms (default: 0 = no auto refresh) */
  refreshInterval?: number
  /** Revalidate on window focus (default: true) */
  revalidateOnFocus?: boolean
}

interface SwrCrudState<T> {
  items: T[]
  response: any
  loading: boolean
  /** Why the list could not be loaded. It is no longer `loading`, and the one before stays on screen. */
  error: string | null
  isValidating: boolean
  isSubmitting: boolean
  editingItem: T | null
  isDialogOpen: boolean
  deleteConfirmOpen: boolean
  deletingItem: T | null
  searchTerm: string
  searchDebounce: string
}

interface SwrCrudActions<T> {
  refresh: () => Promise<void>
  handleCreate: (data: any) => Promise<boolean>
  handleUpdate: (id: string, data: any) => Promise<boolean>
  handleDelete: (id: string) => Promise<boolean>
  handleEdit: (item: T) => void
  handleDeleteClick: (item: T) => void
  handleDeleteConfirm: () => Promise<void>
  openDialog: () => void
  closeDialog: () => void
  setSearchTerm: (term: string) => void
  reset: () => void
}

const SEARCH_DELAY_MS = 300
/** The form closes when the list already has the change, but it does not wait for all of a slow download. */
const LIST_WAIT_MS = 1000

// Some hooks name their rows in English. The notices are read by the person.
const ENTITY_KEYS: Record<string, string> = {
  Patient: 'entities.patient',
  Service: 'entities.service',
  Treatment: 'entities.treatment',
  Supply: 'entities.supply',
  'Fixed Cost': 'entities.fixedCost',
  Medication: 'entities.medication',
  Prescription: 'entities.prescription',
}

export const entityLabel = (name: string, t: (key: string) => string) =>
  name in ENTITY_KEYS ? t(ENTITY_KEYS[name]) : name

export function useSwrCrud<T extends { id: string; name?: string }>(
  config: SwrCrudConfig<T>
): SwrCrudState<T> & SwrCrudActions<T> {
  const { endpoint, includeClinicId, searchParam, staticParams, transformData } = config
  const t = useTranslations()
  const { currentClinic, loading: loadingClinic } = useWorkspace()
  const dialogs = useCrudDialogs<T>()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')

  // The stored one lets the list start loading at the same time as the session. The cookie can be of another tab.
  const clinicId = currentClinic?.id ?? (loadingClinic ? tabClinicId() ?? storedClinicId() : undefined)
  const withoutClinic = Boolean(includeClinicId && !clinicId)

  // One request for the word that was typed, not one for each letter.
  const search = useDebounced(staticParams?.search ?? searchTerm, SEARCH_DELAY_MS)
  const key = useMemo(() => {
    if (withoutClinic) return null
    const url = new URL(endpoint, 'http://localhost')
    if (includeClinicId && clinicId) {
      url.searchParams.set('clinic_id', clinicId)
      url.searchParams.set('clinicId', clinicId)
    }
    for (const [name, value] of Object.entries(staticParams ?? {})) {
      if (name !== 'search') url.searchParams.set(name, value)
    }
    const searchName = staticParams?.search === undefined ? searchParam : 'search'
    if (search && searchName) url.searchParams.set(searchName, search)
    return url.pathname + url.search
  }, [withoutClinic, endpoint, includeClinicId, clinicId, staticParams, searchParam, search])

  const { data, error, isLoading, isValidating, mutate } = useSWR<any, ApiError>(key, getJson, {
    revalidateOnFocus: config.revalidateOnFocus ?? true,
    refreshInterval: config.refreshInterval || 0,
  })
  useOnScreen(key)

  // The previous list stays while the next one loads, but never the one of another clinic.
  const previous = useRef<{ clinicId: string | undefined; data: any }>()
  useBrowserLayoutEffect(() => {
    if (data !== undefined) previous.current = { clinicId, data }
  })
  const response = data ?? (previous.current?.clinicId === clinicId ? previous.current?.data : undefined)
  const loading = withoutClinic ? loadingClinic : isLoading

  const items = useMemo<T[]>(() => {
    const list = Array.isArray(response) ? response : response?.data ?? []
    return transformData ? list.map(transformData) : list
  }, [response, transformData])

  const refresh = useCallback(async () => {
    if (!key) return
    void mutate()
    // The same request, so it travels once. When it fails, the hook already says it.
    await getJsonNow(key).catch(() => undefined)
  }, [key, mutate])

  const entity = entityLabel(config.entityName, t)

  /** Sends the change, says how it went and leaves the list up to date. */
  const save = useCallback(
    async (url: string, method: string, body: unknown, done: string, failed: string): Promise<boolean> => {
      try {
        await sendJson(url, { method, body })
      } catch (failure) {
        const reason = requestErrorMessage(failure, t)
        // Something else has to be set up before: a warning, not a failure.
        if (failure instanceof ApiError && failure.status === 412) toast.warning(reason, { duration: 8000 })
        else toast.error(t(failed, { entity }), { description: reason, duration: 6000 })
        return false
      }
      toast.success(t(done, { entity }))
      const listArrives = refresh()
      // A deleted row that is still on screen could be deleted again
      await (method === 'DELETE' ? listArrives : Promise.race([listArrives, pause(LIST_WAIT_MS)]))
      return true
    },
    [entity, refresh, t]
  )

  const submit = useCallback(async (request: () => Promise<boolean>) => {
    setIsSubmitting(true)
    try {
      return await request()
    } finally {
      setIsSubmitting(false)
    }
  }, [])

  const handleCreate = useCallback(
    (values: any) => {
      const body = includeClinicId && clinicId ? { ...values, clinic_id: clinicId } : values
      return submit(() => save(endpoint, 'POST', body, 'common.createSuccess', 'common.createError'))
    },
    [clinicId, endpoint, includeClinicId, save, submit]
  )

  const handleUpdate = useCallback(
    (id: string, values: any) =>
      submit(() => save(`${endpoint}/${id}`, 'PUT', values, 'common.updateSuccess', 'common.updateError')),
    [endpoint, save, submit]
  )

  const handleDelete = useCallback(
    (id: string) => save(`${endpoint}/${id}`, 'DELETE', undefined, 'common.deleteSuccess', 'common.deleteError'),
    [endpoint, save]
  )

  const { deletingItem, closeDeleteConfirm, reset: resetDialogs } = dialogs
  const handleDeleteConfirm = useCallback(async () => {
    if (deletingItem && (await handleDelete(deletingItem.id))) closeDeleteConfirm()
  }, [closeDeleteConfirm, deletingItem, handleDelete])

  const reset = useCallback(() => {
    resetDialogs()
    setSearchTerm('')
  }, [resetDialogs])

  return {
    // State
    items,
    response,
    loading,
    error: error && data === undefined ? requestErrorMessage(error, t) : null,
    isValidating,
    isSubmitting,
    editingItem: dialogs.editingItem,
    isDialogOpen: dialogs.isDialogOpen,
    deleteConfirmOpen: dialogs.deleteConfirmOpen,
    deletingItem,
    searchTerm,
    searchDebounce: search,

    // Actions
    refresh,
    handleCreate,
    handleUpdate,
    handleDelete,
    handleEdit: dialogs.handleEdit,
    handleDeleteClick: dialogs.handleDeleteClick,
    handleDeleteConfirm,
    openDialog: dialogs.openDialog,
    closeDialog: dialogs.closeDialog,
    setSearchTerm,
    reset,
  }
}

/** Which row is being edited or deleted, and which dialog is open. */
function useCrudDialogs<T>() {
  const [editingItem, setEditingItem] = useState<T | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [deletingItem, setDeletingItem] = useState<T | null>(null)

  const handleEdit = useCallback((item: T) => {
    setEditingItem(item)
    setIsDialogOpen(true)
  }, [])

  const handleDeleteClick = useCallback((item: T) => {
    setDeletingItem(item)
    setDeleteConfirmOpen(true)
  }, [])

  const openDialog = useCallback(() => {
    setEditingItem(null)
    setIsDialogOpen(true)
  }, [])

  const closeDeleteConfirm = useCallback(() => {
    setDeleteConfirmOpen(false)
    setDeletingItem(null)
  }, [])

  const closeDialog = useCallback(() => {
    setIsDialogOpen(false)
    setEditingItem(null)
    closeDeleteConfirm()
  }, [closeDeleteConfirm])

  return {
    editingItem,
    isDialogOpen,
    deleteConfirmOpen,
    deletingItem,
    handleEdit,
    handleDeleteClick,
    openDialog,
    closeDeleteConfirm,
    closeDialog,
    reset: closeDialog,
  }
}

const pause = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms) })

function useDebounced(value: string, delay: number): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}

/**
 * Invalidate all CRUD caches matching a pattern
 * Useful when an action affects multiple entities
 *
 * @example
 * // After deleting a patient, also invalidate treatments
 * invalidateCrudCache(['/api/patients', '/api/treatments'])
 */
export function invalidateCrudCache(endpoints: string[]) {
  endpoints.forEach(endpoint => {
    // Use a filter to match all cache keys starting with the endpoint
    globalMutate(
      key => typeof key === 'string' && key.startsWith(endpoint),
      undefined,
      { revalidate: true }
    )
  })
}
