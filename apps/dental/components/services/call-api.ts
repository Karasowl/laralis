'use client'

import { useCallback } from 'react'
import { useWorkspace } from '@/contexts/workspace-context'

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; message?: string }

type Method = 'GET' | 'POST' | 'DELETE'

/** One call to the API. Status 0 means that it never reached the server. */
async function callApi<T>(url: string, method: Method, body?: object): Promise<ApiResult<T>> {
  try {
    const response = await fetch(url, {
      method,
      credentials: 'include',
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
    const json = await response.json().catch(() => null)
    if (response.ok) return { ok: true, data: json?.data ?? json }
    return { ok: false, status: response.status, message: json?.message }
  } catch {
    return { ok: false, status: 0 }
  }
}

/** Calls the API for the clinic on the screen, because the cookie may be the one of another open tab. */
export function useClinicApi() {
  const clinicId = useWorkspace().currentClinic?.id
  return useCallback(
    <T,>(path: string, method: Method = 'GET', body?: object) =>
      callApi<T>(clinicId ? `${path}?clinicId=${clinicId}` : path, method, body && { ...body, clinic_id: clinicId }),
    [clinicId]
  )
}
