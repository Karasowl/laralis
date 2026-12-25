import { NextResponse } from 'next/server'
import { clearSessionCookies } from '@/lib/security/session-cookies'

export async function POST() {
  return clearSessionCookies(NextResponse.json({ ok: true }))
}
