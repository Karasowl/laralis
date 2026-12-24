import { NextRequest, NextResponse } from 'next/server'
import { clearSessionCookies } from '@/lib/security/session-cookies'

export const dynamic = 'force-dynamic'

/** Way out for a browser that got stuck: forgets everything about Laralis and asks to sign in. */
export async function GET(request: NextRequest) {
  const response = clearSessionCookies(NextResponse.redirect(new URL('/auth/login', request.url)))
  response.headers.set('Clear-Site-Data', '"storage"')
  return response
}
