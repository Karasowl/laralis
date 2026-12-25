'use client'

import { useTranslations } from 'next-intl'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Building2,
  Building,
  Clock,
  Briefcase,
  DollarSign,
  Package,
  Users,
  Lightbulb,
  CheckCircle2,
  Wrench,
  type LucideIcon
} from 'lucide-react'
import { STEP_IDS, STEP_ROUTES, type RequirementId } from '@/app/setup/steps'
import { useAccess } from '@/components/pricing/use-access'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { NoteLink } from '@/components/ui/note-link'
import type { Permission } from '@/lib/permissions/types'

const SETUP: Record<RequirementId, { icon: LucideIcon; permission: Permission }> = {
  depreciation: { icon: Wrench, permission: 'assets.view' },
  fixed_costs: { icon: DollarSign, permission: 'fixed_costs.view' },
  cost_per_min: { icon: Clock, permission: 'settings.view' },
  supplies: { icon: Package, permission: 'supplies.view' },
  service_recipe: { icon: Briefcase, permission: 'services.view' },
}

interface Step {
  key: string
  icon: LucideIcon
  title: string
  content: string
  link?: { href: string; label: string }
}

export default function GettingStartedPage() {
  const t = useTranslations('helpPage.guides.gettingStarted')
  const tSetup = useTranslations('setupWizard.steps')
  const { allowed } = useAccess()

  const own = (key: string, icon: LucideIcon): Step => ({
    key, icon, title: t(`${key}.title`), content: t(`${key}.content`),
  })
  const steps = [
    own('workspace', Building2),
    own('clinic', Building),
    // The ones of the initial setup, with the same names
    ...STEP_IDS.map((id): Step => ({
      key: id,
      icon: SETUP[id].icon,
      title: tSetup(`${id}.title`),
      content: tSetup(`${id}.description`),
      link: allowed(SETUP[id].permission) ? { href: STEP_ROUTES[id], label: tSetup(`${id}.action`) } : undefined,
    })),
    own('patient', Users),
  ]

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

        {/* Steps */}
        <div className="space-y-4">
          {steps.map((step, index) => (
            <Card key={step.key}>
              <CardHeader className="pb-2">
                <div className="flex items-center gap-4">
                  <div className="flex items-center justify-center h-10 w-10 rounded-full bg-primary/10 text-primary font-semibold">
                    {index + 1}
                  </div>
                  <div className="flex items-center gap-3">
                    <step.icon className="h-5 w-5 text-muted-foreground" />
                    <CardTitle className="text-lg">{step.title}</CardTitle>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="sm:pl-[4.5rem]">
                <p className="text-muted-foreground">
                  {step.content}
                </p>
                {step.link && <NoteLink href={step.link.href} className="mt-3">{step.link.label}</NoteLink>}
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Tip */}
        <Alert className="bg-primary/5 border-primary/20">
          <Lightbulb className="h-4 w-4 text-primary" />
          <AlertDescription className="text-primary">
            {t('tip')}
          </AlertDescription>
        </Alert>

        {/* Success indicator */}
        <div className="flex items-center gap-3 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-5 w-5" />
          <span className="font-medium">
            {t('completed')}
          </span>
        </div>
      </div>
    </div>
  )
}
