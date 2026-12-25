'use client'

import { useEffect } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FullPageMessage } from '@/components/ui/full-page-message'
import texts from '@/messages/global-error.json'
import './globals.css'

const readCookie = (name: string) =>
  typeof document === 'undefined' ? undefined : document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1]

/** The last screen left: what broke is the frame of every page, so there are no messages, theme or menu here. */
export default function GlobalError({ error }: { error: Error }) {
  const locale = readCookie('locale') === 'en' ? 'en' : 'es'
  const t = texts[locale]

  useEffect(() => {
    console.error('[global-error]', error)
  }, [error])

  return (
    <html lang={locale} translate="no">
      <body className="font-sans antialiased">
        <title>Laralis</title>
        <FullPageMessage
          icon={<AlertTriangle />}
          title={t.title}
          description={t.description}
          action={<Button onClick={() => window.location.reload()}>{t.retry}</Button>}
        />
      </body>
    </html>
  )
}
