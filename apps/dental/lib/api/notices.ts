import { toast } from 'sonner'
import { ApiError, knownAnswer } from './browser'
import { refreshScreen } from './browser-cache'

type Translate = (key: string) => string

const CONNECTION = 'connection'
const LOAD_FAILED = 'load-failed'

/** The addresses of this screen that could not be loaded. */
const failed = new Set<string>()

/**
 * Something could not be loaded, so an empty list or a zero on screen may not be real.
 *
 * It says nothing while the last answer still counts: checking it again failed, but what is on screen
 * is as good as before.
 */
export function noticeLoadFailure(url: string, error: unknown, t: Translate) {
  if (!(error instanceof ApiError && error.passing) || knownAnswer(url)) return
  failed.add(url)
  toast.error(t('connection.loadFailed'), {
    id: LOAD_FAILED,
    duration: Infinity,
    action: { label: t('connection.retry'), onClick: refreshScreen },
  })
}

export function noticeLoaded(url: string) {
  if (failed.delete(url) && failed.size === 0) toast.dismiss(LOAD_FAILED)
}

/** Another screen is open, and what failed belonged to the previous one. */
export function forgetLoadFailures() {
  if (failed.size > 0) toast.dismiss(LOAD_FAILED)
  failed.clear()
}

/** What is being loaded waits for the connection and will arrive on its own. */
export function noticeConnection(isWaiting: boolean, t: Translate) {
  if (isWaiting) toast.warning(t('connection.waiting'), { id: CONNECTION, duration: Infinity })
  else toast.dismiss(CONNECTION)
}
