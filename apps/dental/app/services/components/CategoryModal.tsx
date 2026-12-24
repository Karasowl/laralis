'use client'

import { useEffect, useState, type ChangeEvent } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { LoadFailedLine } from '@/components/pricing/LoadFailedLine'
import { useFieldError } from '@/components/pricing/use-field-error'
import { FormSection, InputField } from '@/components/ui/form-field'
import { FormModal } from '@/components/ui/form-modal'
import type { CategoryRow } from '@/hooks/use-categories'
import { normalizeText } from '@/lib/ai/data-tools/values'
import { CategoryItem, nameProblem } from './CategoryItem'
import { FocusedContent } from './FocusedContent'
import { useCategoryLabeler } from './use-category-labeler'

interface CategoryModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: CategoryRow[]
  /** The categories could not be read, so an empty list does not mean that there are none */
  loadFailed?: boolean
  onRetry?: () => void
  onCreateCategory: (name: string) => Promise<boolean>
  onUpdateCategory: (id: string, name: string) => Promise<boolean>
  onDeleteCategory: (id: string) => Promise<boolean>
}

const keyOf = ({ id, code, name }: CategoryRow) => id || code || name

/** Services, supplies and expenses use it, each one with its own categories. */
export function CategoryModal({
  open,
  onOpenChange,
  categories,
  loadFailed = false,
  onRetry,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
}: CategoryModalProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const tRoot = useTranslations()
  const fieldError = useFieldError()
  const labelOf = useCategoryLabeler(categories)
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    setName('')
    setProblem(null)
  }, [open])

  // The server compares with the stored names, and the list may show them in another language
  const isTaken = (wanted: string, exceptId?: string) => {
    const shown = categories
      .filter(({ id }) => !exceptId || id !== exceptId)
      .map((category) => labelOf(keyOf(category)))
      .find((label) => normalizeText(label) === normalizeText(wanted))
    if (shown) toast.error(tRoot('categories.errors.duplicate', { name: shown }))
    return Boolean(shown)
  }

  const create = async () => {
    const wrong = nameProblem(name)
    setProblem(wrong)
    if (!wrong && !isTaken(name) && (await onCreateCategory(name.trim()))) onOpenChange(false)
  }

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={t('manage_categories')}
      description={t('manage_categories_description')}
      onSubmit={create}
      submitLabel={t('addCategory')}
      cancelLabel={tCommon('close')}
      // On a short screen the list gives up height, so the buttons are never cut off
      className="flex flex-col"
    >
      <FocusedContent>
        <FormSection>
          <InputField
            label={t('categoryName')}
            value={name}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              setName(event.target.value)
              setProblem(null)
            }}
            placeholder={t('categoryNamePlaceholder')}
            error={fieldError(problem ?? undefined)}
            className="h-11"
          />
          {loadFailed && onRetry && (
            <LoadFailedLine title={t('categories_error')} onRetry={onRetry} className="mt-4" />
          )}
          {categories.length > 0 && (
            <div className="mt-4 space-y-2">
              <p className="text-sm font-medium text-muted-foreground">{tRoot('existing_categories')}</p>
              <div className="flex flex-col gap-2">
                {categories.map((category) => {
                  const key = keyOf(category)
                  return (
                    <CategoryItem
                      key={key}
                      category={category}
                      label={labelOf(key) ?? ''}
                      generalCategory={labelOf('otros') as string}
                      onRename={async (id, name) => !isTaken(name, id) && onUpdateCategory(id, name)}
                      onDelete={onDeleteCategory}
                    />
                  )
                })}
              </div>
            </div>
          )}
        </FormSection>
      </FocusedContent>
    </FormModal>
  )
}
