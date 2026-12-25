import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

/** Every step is ready, so the only thing left is to go in */
export function SetupComplete({ finishing, onFinish }: { finishing: boolean; onFinish: () => void }) {
  const t = useTranslations('setupWizard')

  return (
    <Card className="space-y-4 p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold md:text-2xl">
        <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-700 dark:text-emerald-400" />
        {t('complete.title')}
      </h2>
      <p className="max-w-2xl text-sm text-muted-foreground">{t('complete.description')}</p>
      <Button size="lg" onClick={onFinish} disabled={finishing} className="w-full sm:w-auto">
        {t(finishing ? 'navigation.completing' : 'navigation.completeReady')}
        <ArrowRight className="ml-2 h-4 w-4" />
      </Button>
    </Card>
  )
}
