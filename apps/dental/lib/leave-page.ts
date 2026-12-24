const CHECK_EVERY_MS = 50
const GIVE_UP_MS = 10_000

const isHeld = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

/**
 * For when the app loads another page by itself. The session renews right after each load, and for about a second its
 * library makes the browser ask "Leave site? Changes may not be saved". The person has just chosen to leave.
 */
export async function untilFreeToLeave() {
  const end = Date.now() + GIVE_UP_MS
  while (isHeld() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS))
}
