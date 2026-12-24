import { toast } from 'sonner'
import { ApiError } from './browser'
import { refreshScreen } from './browser-cache'

type Translate = (key: string) => string

const CONNECTION = 'connection'
const LOAD_FAILED = 'load-failed'

let failed = false

/** Something on screen could not be loaded, so an empty list or a zero there is not real. */
export function noticeLoadFailure(error: unknown, t: Translate) {
  if (!(error instanceof ApiError && error.passing)) return
  failed = true
  toast.error(t('connection.loadFailed'), {
    id: LOAD_FAILED,
    duration: Infinity,
    action: { label: t('connection.retry'), onClick: refreshScreen },
  })
}

export function noticeLoaded() {
  if (failed) toast.dismiss(LOAD_FAILED)
  failed = false
}

/** What is being loaded waits for the connection and will arrive on its own. */
export function noticeConnection(isWaiting: boolean, t: Translate) {
  if (isWaiting) toast.warning(t('connection.waiting'), { id: CONNECTION, duration: Infinity })
  else toast.dismiss(CONNECTION)
}
