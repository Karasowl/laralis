/**
 * The Supabase client for the browser, in a file of its own because it weighs 40 KB on every screen.
 * next.config.mjs says that it has no side effects, so the bundle leaves it out when nobody uses it.
 */
export { createBrowserClient } from '@supabase/ssr'
