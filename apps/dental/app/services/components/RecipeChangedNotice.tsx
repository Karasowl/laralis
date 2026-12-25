'use client'

import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import type { NamedRecipeChange } from './use-recipe-of-others'

/** What somebody else changed in the recipe while its window was open. */
export function RecipeChangedNotice({ changes }: { changes: NamedRecipeChange[] }) {
  const t = useTranslations('services')
  const box = useRef<HTMLDivElement>(null)

  // The window did not close, and the reason may be out of sight in a long form
  useEffect(() => {
    if (changes.length > 0) box.current?.focus()
  }, [changes])

  if (changes.length === 0) return null
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="alert"
      className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700 !outline-none dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-300"
    >
      <p className="font-medium">{t('recipe_changed.title')}</p>
      <ul className="list-disc space-y-1 pl-5">
        {changes.map(({ supply_id, name = t('fields.supply'), before, now }) => (
          <li key={supply_id}>
            {now === null
              ? t('recipe_changed.removed', { name })
              : before === null
                ? t('recipe_changed.added', { name, now })
                : t('recipe_changed.changed', { name, before, now })}
          </li>
        ))}
      </ul>
      <p>{t('recipe_changed.review')}</p>
    </div>
  )
}
