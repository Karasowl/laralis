'use client'

import { useCallback, useState } from 'react'
import { formatDateToISO } from '@/lib/date-utils'
import type { LaraClinic } from '../types'

/** Downloads the clinic's data in a file that another AI can read */
export function useClinicExport({ id, name }: LaraClinic) {
  const [exporting, setExporting] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)

  const exportClinic = useCallback(async () => {
    setExporting(true)
    setExportFailed(false)
    try {
      const response = await fetch(`/api/clinic/${id}/export?type=both`)
      if (!response.ok) throw new Error(`The export answered ${response.status}`)
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = `clinic-ai-export-${name.replace(/\s+/g, '-').toLowerCase()}-${formatDateToISO(new Date())}.json`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      console.error('[Lara] Could not export the data:', error)
      setExportFailed(true)
    } finally {
      setExporting(false)
    }
  }, [id, name])

  return { exporting, exportFailed, exportClinic }
}
