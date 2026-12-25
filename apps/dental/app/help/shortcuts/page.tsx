'use client'

import { useTranslations } from 'next-intl'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

interface Shortcut {
  keys: string[]
  action: string
}

// Only what works today. The page promised a search with Ctrl+K and others that never existed
const SHORTCUTS: Shortcut[] = [
  { keys: ['Tab'], action: 'nextField' },
  { keys: ['Shift', 'Tab'], action: 'previousField' },
  { keys: ['Enter'], action: 'save' },
  { keys: ['Esc'], action: 'escape' },
]

function ShortcutKey({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="px-2 py-1 text-xs font-semibold bg-muted border border-border rounded shadow-sm">
      {children}
    </kbd>
  )
}

function ShortcutRow({ shortcut, t }: { shortcut: Shortcut; t: (key: string) => string }) {
  return (
    <div className="flex items-center justify-between py-3 border-b last:border-0">
      <span className="text-muted-foreground">{t(`shortcutsList.${shortcut.action}`)}</span>
      <div className="flex items-center gap-1">
        {shortcut.keys.map((key, i) => (
          <span key={i} className="flex items-center gap-1">
            <ShortcutKey>{key}</ShortcutKey>
            {i < shortcut.keys.length - 1 && <span className="text-muted-foreground">+</span>}
          </span>
        ))}
      </div>
    </div>
  )
}

export default function ShortcutsGuidePage() {
  const t = useTranslations('helpPage.guides.shortcuts')

  return (
    <div className="container max-w-3xl py-8 px-4 md:px-6">
      <PageHeader
        title={t('title')}
        description={t('description')}
        backHref="/help"
      />

      <div className="mt-8 space-y-6">
        {/* Intro */}
        <p className="text-lg text-muted-foreground">
          {t('intro')}
        </p>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t('global')}</CardTitle>
          </CardHeader>
          <CardContent>
            {SHORTCUTS.map((shortcut) => (
              <ShortcutRow key={shortcut.action} shortcut={shortcut} t={t} />
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
