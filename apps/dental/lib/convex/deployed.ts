const RETRY_AFTER_MS = 5 * 60 * 1000
const missingUntil = new Map<string, number>()

/**
 * The app and the Convex functions are deployed separately, in any order. This runs a new function
 * and, while the deployment does not have it, the older one it replaces.
 *
 * Production hides the reason of a failure, so a missing function is recognized by its outcome: the
 * new one fails and the old one works. If both fail the problem is another one and its error goes up.
 */
export async function withPreviousFunction<T>(
  name: string,
  current: () => Promise<T>,
  previous: () => Promise<T>
): Promise<T> {
  if ((missingUntil.get(name) ?? 0) > Date.now()) return previous()

  try {
    return await current()
  } catch (error) {
    const result = await previous()
    if (answeredByConvex(error)) {
      missingUntil.set(name, Date.now() + RETRY_AFTER_MS)
      console.warn(`[convex] ${name} is not available, using the previous function`)
    }
    return result
  }
}

/** A connection that failed once says nothing about which functions are deployed. */
function answeredByConvex(error: unknown) {
  return error instanceof Error && /Could not find|Server Error/i.test(error.message)
}

export function forgetMissingFunctions() {
  missingUntil.clear()
}
