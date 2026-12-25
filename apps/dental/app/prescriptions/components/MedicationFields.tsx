'use client'

import { useRef } from 'react'
import { useFieldArray, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { emptyMedication, type MedicationFormData, type PrescriptionFormData } from '../prescription-form-values'
import { PrescriptionField } from './PrescriptionField'

interface MedicationFieldsProps {
  form: UseFormReturn<PrescriptionFormData>
  errorText: (field: FieldPath<PrescriptionFormData>) => string | undefined
}

export function MedicationFields({ form, errorText }: MedicationFieldsProps) {
  const t = useTranslations('prescriptions')
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' })
  const list = useRef<HTMLDivElement>(null)

  /**
   * The button that was pressed goes away with its medication, and the keyboard would start again from
   * the first field. It goes to the whole medication and not to a field, which opens the keys of a phone.
   */
  const removeAt = (index: number) => {
    remove(index)
    requestAnimationFrame(() => {
      const medications = list.current?.querySelectorAll<HTMLElement>('[role=group]') ?? []
      medications[Math.min(index, medications.length - 1)]?.focus()
    })
  }

  const field = (index: number, name: Exclude<keyof MedicationFormData, 'medication_id'>) => ({
    registration: form.register(`items.${index}.${name}`),
    error: errorText(`items.${index}.${name}`),
    placeholder: t(`placeholders.${name}`),
    compact: true,
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium text-muted-foreground">{t('form.medications')}</h4>
        <Button type="button" variant="outline" size="sm" className="h-11" onClick={() => append(emptyMedication())}>
          <Plus className="mr-1 h-4 w-4" />
          {t('actions.add_medication')}
        </Button>
      </div>

      <div ref={list} className="space-y-3">
        {fields.map(({ id }, index) => (
          <Card key={id} role="group" tabIndex={-1} aria-label={`${t('fields.medication')} ${index + 1}`}>
            <CardContent className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                {/* In one piece, or on a page translated by the browser it keeps its number when another one is removed */}
                <span className="text-sm font-medium text-muted-foreground">{`${t('fields.medication')} ${index + 1}`}</span>
                {fields.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="-my-3 -mr-3 text-destructive hover:text-destructive"
                    aria-label={t('actions.remove_medication', { number: index + 1 })}
                    onClick={() => removeAt(index)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <PrescriptionField label={t('fields.medication_name')} required {...field(index, 'medication_name')} />
                <PrescriptionField label={t('fields.strength')} {...field(index, 'medication_strength')} />
                <PrescriptionField label={t('fields.form')} {...field(index, 'medication_form')} />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                <PrescriptionField label={t('fields.dosage')} required {...field(index, 'dosage')} />
                <PrescriptionField label={t('fields.frequency')} required {...field(index, 'frequency')} />
                <PrescriptionField label={t('fields.duration')} {...field(index, 'duration')} />
                <PrescriptionField label={t('fields.quantity')} {...field(index, 'quantity')} />
              </div>

              <PrescriptionField label={t('fields.instructions')} {...field(index, 'instructions')} />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
