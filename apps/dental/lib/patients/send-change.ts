import { withClinic } from './use-clinic-id'

/** No change takes this long. After that the answer is not coming, and the window would stay locked */
const LONGEST_WAIT_MS = 30_000

/**
 * Sends a change to the clinic on screen, which goes in the address and in the body. A connection
 * that hangs ends like one that is lost. All of them can be sent again without being repeated.
 */
export function sendChange(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body: object | undefined,
  clinicId: string | undefined
): Promise<Response> {
  return fetch(withClinic(path, clinicId), {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: body && JSON.stringify({ clinic_id: clinicId, ...body }),
    signal: AbortSignal.timeout?.(LONGEST_WAIT_MS),
  })
}
