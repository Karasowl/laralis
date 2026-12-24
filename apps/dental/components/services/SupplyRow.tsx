'use client'

import * as React from 'react'
import { Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { recipeCostCents } from '@/components/pricing/service-price'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import type { ApiResult } from './call-api'
import { DeleteSupply } from './DeleteSupply'
import type { CatalogSupply } from './quick-service'

interface SupplyRowProps {
  supply: CatalogSupply
  /** What was typed. Undefined when the supply is not in the recipe. */
  quantity?: string
  wrong: boolean
  onQuantity: (id: string, typed: string) => void
  onRemove: (id: string) => void
  /** Deletes it from the clinic. Without it the role cannot. */
  onDelete?: (id: string) => Promise<ApiResult<unknown>>
}

/** One supply of the catalog. Memoized, because a clinic may have hundreds and only one changes at a time. */
export const SupplyRow = React.memo(function SupplyRow({ supply, quantity, wrong, onQuantity, onRemove, onDelete }: SupplyRowProps) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const errorId = React.useId()
  const row = React.useRef<HTMLLIElement>(null)
  const deleteButton = React.useRef<HTMLButtonElement>(null)
  const [askingToDelete, setAskingToDelete] = React.useState(false)
  const { id, name } = supply

  // A deleted supply goes away with the button that had the keyboard, which would go back to the start of the window
  React.useLayoutEffect(() => {
    const gone = row.current
    return () => {
      if (!gone?.contains(document.activeElement)) return
      const neighbor = gone.nextElementSibling ?? gone.previousElementSibling
      if (neighbor instanceof HTMLElement) neighbor.focus()
    }
  }, [])

  return (
    // The keyboard waits on the row, not on its field, which on a phone would open the one of the screen
    <li ref={row} tabIndex={-1} className="p-3 space-y-2 !outline-none">
      <div>
        <p className="font-medium break-words">{name}</p>
        <p className="text-xs text-muted-foreground">
          {supply.portions > 0
            ? t('wizard.cost_per_portion', { cost: formatCurrency(recipeCostCents([{ qty: 1, supply }])) })
            : t('unknown_cost')}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          inputMode="decimal"
          step="any"
          className={cn('w-24', wrong && 'border-destructive')}
          placeholder={t('quantityPlaceholder')}
          aria-label={t('wizard.quantity_of', { name })}
          aria-invalid={wrong}
          aria-describedby={wrong ? errorId : undefined}
          value={quantity ?? ''}
          onChange={(event) => onQuantity(id, event.target.value)}
        />
        {quantity !== undefined && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('wizard.remove_from_recipe', { name })}
            onClick={() => {
              row.current?.focus()
              onRemove(id)
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
        {onDelete && (
          <Button
            ref={deleteButton}
            type="button"
            variant="ghost"
            className="ml-auto px-3"
            aria-label={t('wizard.delete_from_catalog', { name })}
            aria-expanded={askingToDelete}
            onClick={() => setAskingToDelete((asking) => !asking)}
          >
            {tCommon('delete')}
          </Button>
        )}
      </div>
      {wrong && <p id={errorId} className="text-sm text-destructive">{t('wizard.quantity_error')}</p>}
      {onDelete && askingToDelete && (
        <DeleteSupply
          supply={supply}
          onDelete={onDelete}
          onClose={() => {
            setAskingToDelete(false)
            deleteButton.current?.focus()
          }}
        />
      )}
    </li>
  )
})
