'use client'

import { useId, useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronDown, Play, RotateCcw, Sliders } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { InputField } from '@/components/ui/form-field'
import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import { cn } from '@/lib/utils'
import type { ScenarioField, ScenarioForm } from '../scenario'

interface SimulationControlsProps {
  values: ScenarioForm
  invalid: ScenarioField[]
  /** Real numbers of the clinic, to compare with. */
  numbers: BreakEvenNumbers
  onFieldChange: (field: ScenarioField, value: string) => void
  onApply: () => void
  onReset: () => void
}

export const simulationFieldId = (name: ScenarioField) => `simulation-${name}`

export function SimulationControls({
  values,
  invalid,
  numbers,
  onFieldChange,
  onApply,
  onReset,
}: SimulationControlsProps) {
  const t = useTranslations('equilibrium')
  const [isExpanded, setIsExpanded] = useState(false)
  const contentId = useId()

  const variableCost = `${numbers.variableCostPercentage.toFixed(1)}%`

  const errors: Record<ScenarioField, string> = {
    workDays: t('validation.workDays'),
    variableCostPercentage: t('validation.variableCost'),
    safetyMarginPercentage: t('validation.safetyMargin'),
    manualMonthlyTarget: t('validation.manualTarget'),
  }
  const field = (name: ScenarioField) => ({
    id: simulationFieldId(name),
    type: 'number' as const,
    value: values[name],
    error: invalid.includes(name) ? errors[name] : undefined,
    onChange: (value: unknown) => onFieldChange(name, String(value)),
  })

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onApply()
  }

  return (
    <section>
      <Card>
        <h2>
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-controls={contentId}
            onClick={() => setIsExpanded((current) => !current)}
            className="flex w-full items-center gap-3 rounded-lg p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-6"
          >
            <span className="shrink-0 rounded-lg bg-slate-100 p-2 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
              <Sliders className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-medium leading-none tracking-tight">{t('simulation.title')}</span>
              <span className="mt-1.5 block text-sm text-muted-foreground">{t('simulation.description')}</span>
            </span>
            <ChevronDown
              className={cn('h-4 w-4 shrink-0 transition-transform duration-300', isExpanded && 'rotate-180')}
              aria-hidden="true"
            />
          </button>
        </h2>

        {/* Closed, its fields leave the keyboard order. Open, it is as tall as it needs. */}
        <div
          id={contentId}
          className={cn(
            'grid transition-all duration-300 ease-in-out',
            isExpanded ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0'
          )}
        >
          <div className="overflow-hidden">
            <CardContent className="p-4 pt-1 sm:p-6 sm:pt-1">
              <form onSubmit={handleSubmit} noValidate className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <InputField
                    {...field('workDays')}
                    label={t('simulation.work_days_label')}
                    min={1}
                    max={31}
                    step={1}
                    helperText={t('simulation.work_days_hint', { value: numbers.workDays })}
                  />
                  <InputField
                    {...field('variableCostPercentage')}
                    label={t('simulation.variable_cost_label')}
                    min={0}
                    max={100}
                    step="0.1"
                    helperText={
                      numbers.variableCostSource === 'calculated'
                        ? t('simulation.variable_cost_calculated', {
                            value: variableCost,
                            sample: numbers.variableCostSampleSize,
                            days: numbers.variableCostDays,
                          })
                        : t('simulation.variable_cost_fallback', { value: variableCost })
                    }
                  />
                  <InputField
                    {...field('safetyMarginPercentage')}
                    label={t('simulation.safety_margin_label')}
                    min={0}
                    max={200}
                    step="0.5"
                    helperText={values.manualMonthlyTarget.trim() === ''
                      ? t('simulation.safety_margin_hint')
                      : t('simulation.safety_margin_unused')}
                  />
                  <InputField
                    {...field('manualMonthlyTarget')}
                    label={t('simulation.manual_target_label')}
                    min={0}
                    step="0.01"
                    placeholder="--"
                    helperText={t('simulation.manual_target_hint')}
                  />
                </div>

                <div className="flex flex-wrap gap-3 border-t pt-4">
                  <Button type="submit" className="flex-1 sm:flex-none">
                    <Play className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t('simulation.apply')}
                  </Button>
                  <Button type="button" variant="outline" onClick={onReset} className="flex-1 sm:flex-none">
                    <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t('simulation.reset')}
                  </Button>
                </div>
              </form>
            </CardContent>
          </div>
        </div>
      </Card>
    </section>
  )
}
