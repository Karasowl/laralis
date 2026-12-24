'use client'

import { useTranslations } from 'next-intl'
import { Copy, Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'

/** The only time these codes can be seen: afterwards only their fingerprint is stored. */
export function RecoveryCodes({ codes }: { codes: string[] }) {
  const t = useTranslations('settings.security.twoStep')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      toast.success(t('copied'))
    } catch {
      toast.error(t('errors.copy'))
    }
  }

  const download = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([codes.join('\n')], { type: 'text/plain' }))
    link.download = t('fileName')
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <div className="space-y-4 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
      <div>
        <h3 className="font-semibold">{t('codesTitle')}</h3>
        <p className="text-sm text-muted-foreground">{t('codesText')}</p>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code} className="rounded bg-background px-3 py-2 font-mono text-sm font-semibold tracking-widest">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={copy}>
          <Copy className="mr-2 h-4 w-4" aria-hidden />
          {t('copy')}
        </Button>
        <Button variant="outline" onClick={download}>
          <Download className="mr-2 h-4 w-4" aria-hidden />
          {t('download')}
        </Button>
      </div>
    </div>
  )
}
