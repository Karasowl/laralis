'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useFieldError } from '@/components/pricing/use-field-error'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { CategoryRow } from '@/hooks/use-categories'
import { cn } from '@/lib/utils'

const MAX_LETTERS = 100
const ACTION = 'min-h-11 shrink-0 rounded-md px-2 text-sm disabled:opacity-50'

/** The key of the text that says what is wrong with a name, or null when it can be saved. */
export function nameProblem(name: string): string | null {
  const { length } = name.trim()
  if (length === 0) return 'categories.errors.name'
  return length > MAX_LETTERS ? 'categories.errors.name_long' : null
}

interface CategoryItemProps {
  category: CategoryRow
  /** Where the things of this category go when it is deleted */
  generalCategory: string
  onRename: (id: string, name: string) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
}

export function CategoryItem({ category, generalCategory, onRename, onDelete }: CategoryItemProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const fieldError = useFieldError()
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view')
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<string | undefined>()
  const [saving, setSaving] = useState(false)

  const id = category.id
  const label = category.display_name || category.name || category.code || ''
  const comesWithLaralis = !!category.is_system && !category.clinic_id

  const go = (next: typeof mode) => {
    setMode(next)
    setName(label)
    setProblem(undefined)
  }

  // The page says why the server refused. This tells, next to the category, that nothing changed.
  const save = async (change: () => Promise<boolean>, done: string, failed: string) => {
    setSaving(true)
    const saved = await change()
    setSaving(false)
    if (!saved) return setProblem(t(failed))
    toast.success(t(done))
    go('view')
  }

  const rename = () => {
    const wrong = nameProblem(name)
    if (wrong) return setProblem(fieldError(wrong))
    return save(() => onRename(id as string, name.trim()), 'category_renamed', 'category_not_renamed')
  }

  const problemText = problem && (
    // The last category is right above the buttons of the dialog, which would hide this line
    <p role="alert" ref={(line) => line?.scrollIntoView?.({ block: 'nearest' })} className="mt-1 text-sm text-destructive">
      {problem}
    </p>
  )

  if (mode === 'delete') {
    const question = t('category_delete_question', { name: label })
    return (
      <div role="group" aria-label={question} className="rounded-lg border border-destructive/30 p-3 text-sm">
        <p className="break-words font-medium">{question}</p>
        <p className="text-muted-foreground">{t('category_delete_moves', { category: generalCategory })}</p>
        {problemText}
        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" className="h-11" autoFocus disabled={saving} onClick={() => go('view')}>
            {tCommon('cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="h-11"
            disabled={saving}
            onClick={() => save(() => onDelete(id as string), 'category_deleted', 'category_not_deleted')}
          >
            {tCommon('delete')}
          </Button>
        </div>
      </div>
    )
  }

  if (mode === 'rename') {
    return (
      <div>
        <div className="flex flex-wrap items-center justify-end sm:flex-nowrap">
          <Input
            aria-label={`${tCommon('edit')}: ${label}`}
            aria-invalid={!!problem}
            autoFocus
            className="basis-full border-border sm:basis-auto"
            value={name}
            disabled={saving}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              // The form around it creates another category
              event.preventDefault()
              rename()
            }}
          />
          <button type="button" className={cn(ACTION, 'text-primary')} disabled={saving} onClick={rename}>{tCommon('update')}</button>
          <button type="button" className={cn(ACTION, 'text-muted-foreground')} disabled={saving} onClick={() => go('view')}>{tCommon('cancel')}</button>
        </div>
        {problemText}
      </div>
    )
  }

  return (
    <div className="flex items-center">
      <Badge variant="secondary" className="min-w-0 flex-1 justify-start rounded-2xl text-xs">
        <span className="min-w-0 break-words">{label}</span>
        {comesWithLaralis && <span className="ml-2 shrink-0 font-normal text-muted-foreground">{t('category_default')}</span>}
      </Badge>
      {id && !comesWithLaralis && (
        <>
          <button type="button" className={cn(ACTION, 'text-primary')} aria-label={`${tCommon('edit')}: ${label}`} onClick={() => go('rename')}>
            {tCommon('edit')}
          </button>
          <button type="button" className={cn(ACTION, 'text-destructive')} aria-label={`${tCommon('delete')}: ${label}`} onClick={() => go('delete')}>
            {tCommon('delete')}
          </button>
        </>
      )}
    </div>
  )
}
