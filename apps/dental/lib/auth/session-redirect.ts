import { NextResponse } from 'next/server'

type Answer = Response | null | undefined | void

/**
 * When the session has just ended, the auth library has to redirect and clear the cookies in the same answer.
 * It copies the redirect into an ordinary answer: the address stays in a header, the status is 200 and the person
 * sees an empty page. This makes it a redirect again and keeps the cookies.
 */
export function restoreRedirect(answer: Answer, requestUrl: string): Answer {
  const location = answer?.headers.get('location')
  if (!answer || !location || answer.status !== 200) return answer

  const redirect = NextResponse.redirect(new URL(location, requestUrl))
  const cookies = answer instanceof NextResponse ? answer.cookies.getAll() : []
  for (const cookie of cookies) redirect.cookies.set(cookie)
  return redirect
}
