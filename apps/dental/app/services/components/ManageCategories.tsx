'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { useCategoryNames } from '@/components/ui/category-select'
import { useCategories } from '@/hooks/use-categories'
import { CategoryModal } from './CategoryModal'

interface ManageCategoriesProps {
  type: 'assets' | 'fixed_costs'
  disabled: boolean
  /** What was in a category that was renamed or deleted moved to another one */
  onMoved: () => void
}

/** The button of a screen, with the window where the names of its categories are corrected. */
export function ManageCategories({ type, disabled, onMoved }: ManageCategoriesProps) {
  const t = useTranslations()
  const [open, setOpen] = useState(false)
  const { categories, error, refresh, createCategory, updateCategory, deleteCategory } = useCategories(type)
  const { nameOf } = useCategoryNames(type)

  const reloadAfter = async (change: Promise<boolean>) => {
    const changed = await change
    if (changed) onMoved()
    return changed
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} disabled={disabled} className="w-full sm:w-auto">
        {t('services.manage_categories')}
      </Button>
      <CategoryModal
        open={open}
        onOpenChange={setOpen}
        categories={categories.map((category) => ({ ...category, display_name: nameOf(category) }))}
        example={t(type === 'assets' ? 'assets.categoryExample' : 'fixedCosts.categoryExample')}
        loadFailed={Boolean(error) && categories.length === 0}
        onRetry={refresh}
        onCreateCategory={createCategory}
        onUpdateCategory={(id, name) => reloadAfter(updateCategory(id, name))}
        onDeleteCategory={(id) => reloadAfter(deleteCategory(id))}
      />
    </>
  )
}
