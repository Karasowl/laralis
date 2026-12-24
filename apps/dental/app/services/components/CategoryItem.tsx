'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useDoubleTapGuard } from '@/components/pricing/use-double-tap-guard'
import { useFieldError } from '@/components/pricing/use-field-error'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { CategoryRow } from '@/hooks/use-categories'
import { cn } from '@/lib/utils'
import { comesWithLaralis } from './service-row'

const MAX_LETTERS = 100
const ACTION = 'min-h-11 shrink-0 rounded-md px-2 text-sm aria-disabled:opacity-50'
const CONFIRM = 'h-11 aria-disabled:opacity-50'

/** The key of the text that says what is wrong with a name, or null when it can be saved. */
export function nameProblem(name: string): string | null {
  const { length } = name.trim()
  if (length === 0) return 'categories.errors.name'
  return length > MAX_LETTERS ? 'categories.errors.name_long' : null
}

interface CategoryItemProps {
  category: CategoryRow
  /** The name that the person reads */
  label: string
  /** Where the things of this category go when it is deleted */
  generalCategory: string
  onRename: (id: string, name: string) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
}

export function CategoryItem({ category, label, generalCategory, onRename, onDelete }: CategoryItemProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const fieldError = useFieldError()
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view')
  // The button that opened the last mode takes the keyboard again when it comes back
  const [lastMode, setLastMode] = useState(mode)
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<string | undefined>()
  const [saving, setSaving] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // The question and the name open with their buttons under the finger that asked for them
  const leaveOutDoubleTap = useDoubleTapGuard(mode)

  const id = category.id
  const isShared = comesWithLaralis(category)

  const go = (next: typeof mode) => {
    setLastMode(mode)
    setMode(next)
    setName(label)
    setProblem(undefined)
  }

  // A disabled control drops the keyboard, so while it saves they keep it and do nothing
  const press = (action: () => void) => ({ 'aria-disabled': saving, onClick: () => { if (!saving) action() } })

  // The page says why the server refused. This tells, next to the category, that nothing changed.
  const save = async (change: () => Promise<boolean>, done: string, failed: string) => {
    setSaving(true)
    const saved = await change()
    setSaving(false)
    if (saved) {
      toast.success(t(done))
      go('view')
    } else setProblem(t(failed))
    return saved
  }

  const rename = () => {
    if (saving) return
    const wrong = nameProblem(name)
    if (wrong) setProblem(fieldError(wrong))
    else save(() => onRename(id as string, name.trim()), 'category_renamed', 'category_not_renamed')
  }

  const remove = async () => {
    // Its buttons go away with it, so the keyboard moves to a category next to it, or stays in the window
    const near =
      box.current?.nextElementSibling?.querySelector('button') ??
      box.current?.previousElementSibling?.querySelector('button') ??
      box.current?.closest<HTMLElement>('[tabindex="-1"]')
    if (await save(() => onDelete(id as string), 'category_deleted', 'category_not_deleted')) near?.focus()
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
      <div
        ref={box}
        role="group"
        aria-label={question}
        className="break-words rounded-lg border border-destructive/30 p-3 text-sm"
        onClickCapture={leaveOutDoubleTap}
      >
        <p className="font-medium">{question}</p>
        <p className="text-muted-foreground">{t('category_delete_moves', { category: generalCategory })}</p>
        {problemText}
        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" className={CONFIRM} autoFocus {...press(() => go('view'))}>
            {tCommon('cancel')}
          </Button>
          <Button type="button" variant="destructive" size="sm" className={CONFIRM} {...press(remove)}>
            {tCommon('delete')}
          </Button>
        </div>
      </div>
    )
  }

  if (mode === 'rename') {
    return (
      <div onClickCapture={leaveOutDoubleTap}>
        <div className="flex flex-wrap items-center justify-end sm:flex-nowrap">
          <Input
            aria-label={`${tCommon('edit')}: ${label}`}
            aria-invalid={!!problem}
            autoFocus
            // On a phone the buttons go below it, and this margin brings them into view together
            className="basis-full scroll-mb-14 border-border read-only:opacity-50 sm:basis-auto"
            value={name}
            readOnly={saving}
            onChange={(event) => {
              setName(event.target.value)
              setProblem(undefined)
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              // The form around it creates another category
              event.preventDefault()
              rename()
            }}
          />
          <button type="button" className={cn(ACTION, 'text-primary')} {...press(rename)}>{tCommon('update')}</button>
          <button type="button" className={cn(ACTION, 'text-muted-foreground')} {...press(() => go('view'))}>{tCommon('cancel')}</button>
        </div>
        {problemText}
      </div>
    )
  }

  return (
    <div className="flex items-center">
      <Badge variant="secondary" className="min-w-0 flex-1 justify-start rounded-2xl text-xs">
        <span className="min-w-0 break-words">{label}</span>
        {isShared && <span className="ml-2 shrink-0 font-normal text-muted-foreground">{t('category_default')}</span>}
      </Badge>
      {id && !isShared && (
        <>
          <button
            type="button"
            className={cn(ACTION, 'text-primary')}
            aria-label={`${tCommon('edit')}: ${label}`}
            autoFocus={lastMode === 'rename'}
            onClick={() => go('rename')}
          >
            {tCommon('edit')}
          </button>
          <button
            type="button"
            className={cn(ACTION, 'text-destructive')}
            aria-label={`${tCommon('delete')}: ${label}`}
            autoFocus={lastMode === 'delete'}
            onClick={() => go('delete')}
          >
            {tCommon('delete')}
          </button>
        </>
      )}
    </div>
  )
}
