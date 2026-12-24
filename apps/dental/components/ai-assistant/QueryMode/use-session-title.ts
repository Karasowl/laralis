'use client'

import { useTranslations } from 'next-intl'

/** Title that conversations were saved with before they had one of their own, in any language */
const OLD_DEFAULT_TITLE = 'Nueva conversación'

/** The title to show for a saved conversation */
export function useSessionTitle() {
  const t = useTranslations('aiAssistant.query')
  return (title: string | null) => (!title || title === OLD_DEFAULT_TITLE ? t('defaultSessionTitle') : title)
}
