import { redirect } from 'next/navigation'

/**
 * The reports live in the tabs of the panel. The address stays for old links, and as a
 * route it jumps at once, where a page would show the loading screen of the app first.
 */
export function GET() {
  redirect('/')
}
