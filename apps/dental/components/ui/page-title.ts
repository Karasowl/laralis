'use client'

import { useEffect } from 'react'

const APP_NAME = 'Laralis'

/** Name of the page in the browser tab, in the history and for screen readers. */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · ${APP_NAME}`
    return () => {
      document.title = APP_NAME
    }
  }, [title])
}
