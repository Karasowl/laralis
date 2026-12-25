'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, RotateCw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { requestErrorMessage, sendJson } from '@/lib/api/browser'

interface StepPanelProps {
  step: { id: string; title: string; caption: string; action: { href: string; label: string } }
  /** The clinic does not have it yet. It is not said while nobody can tell. */
  missing: boolean
  clinicId?: string
  checking: boolean
  onRefresh: () => Promise<unknown>
}

/** What the open step asks for, and how to go on when the clinic does without it. */
export function StepPanel({ step, missing, clinicId, checking, onRefresh }: StepPanelProps) {
  const router = useRouter()
  const tRoot = useTranslations()
  const t = useTranslations('setupWizard')
  const [answering, setAnswering] = useState(false)

  const openScreen = () => {
    try { sessionStorage.setItem('return_to_setup', '1') } catch {}
    router.push(`${step.action.href}?${new URLSearchParams({ from: 'setup', ...(clinicId && { clinicId }) })}`)
  }

  const goOnWithoutEquipment = async () => {
    setAnswering(true)
    try {
      await sendJson(`/api/setup/equipment${clinicId ? `?clinicId=${encodeURIComponent(clinicId)}` : ''}`, { method: 'POST' })
      await onRefresh()
    } catch (error) {
      toast.error(requestErrorMessage(error, tRoot))
    } finally {
      setAnswering(false)
    }
  }

  return (
    <div className="rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/10 via-primary/5 to-primary/20 p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase text-primary">{t('primaryPanel.title')}</p>
      <h4 className="mt-2 text-lg font-semibold leading-tight">{step.title}</h4>
      <p className="mt-2 text-sm text-muted-foreground">{step.caption}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="lg" onClick={openScreen} className="flex-1 min-w-[200px] justify-center">
          {step.action.label}
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
        <Button variant="outline" onClick={() => void onRefresh()} disabled={checking}>
          <RotateCw className="mr-2 h-4 w-4" />
          {checking ? t('primaryPanel.refreshing') : t('primaryPanel.refresh')}
        </Button>
      </div>
      {missing && step.id === 'depreciation' && (
        <div className="mt-4 space-y-3 border-t border-primary/20 pt-4">
          <p className="text-sm text-muted-foreground">{t('withoutEquipment.hint')}</p>
          <Button variant="outline" className="h-11 w-full sm:w-auto" onClick={goOnWithoutEquipment} disabled={answering}>
            {t('withoutEquipment.action')}
          </Button>
        </div>
      )}
      {missing && step.id === 'supplies' && (
        <p className="mt-4 border-t border-primary/20 pt-4 text-sm text-muted-foreground">{t('withoutSupplies')}</p>
      )}
    </div>
  )
}
