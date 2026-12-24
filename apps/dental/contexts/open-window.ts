import { mutate } from 'swr'
import { SESSION_URL } from '@/lib/api/browser'

/**
 * What the person is writing in a window when the session ends.
 *
 * The session can expire while a window with fields is open. The window says so, and what was written
 * has to be there after signing in again in another tab, to be able to save it. When the person signed
 * out themselves, nothing stays.
 */

let signedOut = false

/** The person signed out themselves. What was on screen is not for who signs in next. */
export function noticeSignedOut() {
  signedOut = true
}

// The last step of Lara shows what it is about to save, without any field
const BEING_WRITTEN = '[role="dialog"] input, [role="dialog"] textarea, [data-testid="lara-entry-assistant"]'

const hasOpenWindow = () => document.querySelector(BEING_WRITTEN) !== null

if (typeof window !== 'undefined') {
  // Registered before the listener of the auth library. When it hears that another tab signed in, it loads
  // the screen anew, and the window would close.
  window.addEventListener('storage', (event) => {
    if (event.key !== null) {
      if (hasOpenWindow()) event.stopImmediatePropagation()
      return
    }
    // Signing out empties the whole storage, which is told without the name of a key.
    noticeSignedOut()
    void mutate(SESSION_URL, null, { revalidate: false })
  })
}

/** Whether the person signed out themselves, here or in another tab. */
export const signedOutOnPurpose = () => signedOut

/** Whether what is on screen has to stay although the server no longer knows the session. */
export const keepsOpenWindow = () => !signedOut && hasOpenWindow()
