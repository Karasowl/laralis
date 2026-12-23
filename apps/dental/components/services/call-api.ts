export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; message?: string }

/** One call to the API. Status 0 means that it never reached the server. */
export async function callApi<T>(url: string, method: 'GET' | 'POST' | 'DELETE' = 'GET', body?: unknown): Promise<ApiResult<T>> {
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
