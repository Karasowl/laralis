'use client'

import { useTranslations } from 'next-intl'
import { Toaster as Sonner } from 'sonner'
import { useTheme } from '@/components/providers/theme-provider'

// Below the top bar, so a message never covers the menu button or the close button of a window
const BELOW_TOP_BAR = { top: 72 }

/** The messages of the whole app. It is mounted once, in the root layout. */
export function Toaster() {
  const t = useTranslations('common')
  const { resolvedTheme } = useTheme()

  return (
    <Sonner
      richColors
      position="top-right"
      theme={resolvedTheme === 'light' ? 'light' : 'dark'}
      offset={BELOW_TOP_BAR}
      mobileOffset={BELOW_TOP_BAR}
      containerAriaLabel={t('notifications')}
      toastOptions={{ style: { borderRadius: '12px' } }}
      // The red of the library is a little too light over its pink
      style={resolvedTheme === 'light' ? ({ '--error-text': 'hsl(0 74% 42%)' } as React.CSSProperties) : undefined}
    />
  )
}
