'use client'

import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Check, Search, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { LoadFailedLine } from '@/components/pricing/LoadFailedLine'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'
import { Loading } from '@/components/ui/loading'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { matchesSearch } from './matches-search'
import { portionCostCents, type ClinicSupplies, type ListedSupply } from './use-recipe-supplies'

interface SupplyMultiSelectorProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  clinicSupplies: ClinicSupplies
  onConfirm: (selectedIds: string[]) => void
  alreadySelectedIds: string[]
  t: (key: string, values?: Record<string, string | number>) => string
}

export function SupplyMultiSelector({
  open,
  onOpenChange,
  clinicSupplies,
  onConfirm,
  alreadySelectedIds,
  t,
}: SupplyMultiSelectorProps) {
  const { supplies, loading, loadFailed, retry } = clinicSupplies
  const tCommon = useTranslations('common')
  const [search, setSearch] = React.useState('')
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const opener = React.useRef<HTMLElement | null>(null)
  const content = React.useRef<HTMLDivElement>(null)

  // Reset selection when dialog opens
  React.useEffect(() => {
    if (open) {
      setSelected(new Set())
      setSearch('')
    }
  }, [open])

  const missing = React.useMemo(
    () =>
      supplies
        .filter(({ id }) => !alreadySelectedIds.includes(id))
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')),
    [supplies, alreadySelectedIds]
  )
  const shown = missing.filter(({ name }) => matchesSearch(search, name))
  const allShownSelected = shown.every(({ id }) => selected.has(id))

  /** The ones that the search hides stay as they were. */
  const select = (changed: ListedSupply[], add: boolean) => {
    const next = new Set(selected)
    for (const { id } of changed) {
      if (add) next.add(id)
      else next.delete(id)
    }
    setSelected(next)
  }

  const handleConfirm = () => {
    // The window takes a moment to go away, and a second tap would add them again
    if (!open) return
    onConfirm(Array.from(selected))
    onOpenChange(false)
  }

  const handleAutoFocus = (event: Event) => {
    opener.current = document.activeElement as HTMLElement | null
    // On a touch screen the keyboard would cover the list before anyone asked to search
    if (!window.matchMedia?.('(pointer: coarse)').matches) return
    event.preventDefault()
    ;(event.currentTarget as HTMLElement).focus()
  }

  // The window behind must not jump when this one closes, so it only moves when the new supplies pushed the button away
  const handleCloseAutoFocus = (event: Event) => {
    event.preventDefault()
    opener.current?.focus({ preventScroll: true })
    opener.current?.scrollIntoView({ block: 'nearest' })
  }

  // The notice goes away with its button, and the keyboard would end in the window behind
  const handleRetry = () => {
    content.current?.focus()
    void retry()
  }

  const costText = (supply: ListedSupply) => {
    const cost = portionCostCents(supply)
    return cost === null ? t('unknown_cost') : t('wizard.cost_per_portion', { cost: formatCurrency(cost) })
  }

  const emptyText = () => {
    if (supplies.length === 0) return t('noSuppliesAvailable')
    return missing.length === 0 ? t('all_supplies_added') : t('no_supplies_found')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        {/* Higher z-index overlay to appear above other modals */}
        <DialogPrimitive.Overlay
          className={cn(
            "fixed inset-0 z-[80] bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
          )}
        />
        {/* Higher z-index content to appear above other modals */}
        <DialogPrimitive.Content
          ref={content}
          className={cn(
            "fixed left-[50%] top-[50%] z-[90] flex max-h-[90vh] w-full max-w-2xl translate-x-[-50%] translate-y-[-50%] flex-col gap-4 overflow-y-auto border bg-background p-6 pb-0 shadow-lg duration-200 focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] sm:rounded-lg"
          )}
          onOpenAutoFocus={handleAutoFocus}
          onCloseAutoFocus={handleCloseAutoFocus}
        >
          <DialogHeader>
            <DialogTitle>{t('add_multiple_supplies')}</DialogTitle>
            <DialogDescription>
              {t('add_multiple_supplies_description')}
            </DialogDescription>
          </DialogHeader>

          {/* Search bar */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder={t('search_supplies')}
              aria-label={t('search_supplies')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex h-11 w-full rounded-md border border-border bg-background pl-10 pr-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
          </div>

          {/* Select all button */}
          {shown.length > 0 && (
            <div className="flex items-center gap-2 px-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => select(shown, !allShownSelected)}
                className="h-11 text-xs"
              >
                {allShownSelected ? t('deselect_all') : t('select_all')}
              </Button>
              <span className="text-xs text-muted-foreground">
                {t('selected_count', { count: selected.size })}
              </span>
            </div>
          )}

          {/* Supplies list. A short screen has no room for it, so there the whole dialog scrolls */}
          <div className="flex-1 overflow-y-auto border rounded-md scrollbar-thin scrollbar-thumb-muted-foreground/30 scrollbar-track-transparent hover:scrollbar-thumb-muted-foreground/50 [@media(max-height:500px)]:flex-none [@media(max-height:500px)]:overflow-visible">
            {loading ? (
              <Loading compact message={tCommon('loading')} />
            ) : loadFailed ? (
              <LoadFailedLine title={t('wizard.supplies_error')} onRetry={handleRetry} className="justify-center p-8" />
            ) : shown.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">{emptyText()}</div>
            ) : (
              <div className="divide-y">
                {shown.map((supply) => (
                  <label
                    key={supply.id}
                    className="flex items-center gap-3 p-3 hover:bg-muted/50 cursor-pointer transition-colors"
                  >
                    <Checkbox
                      checked={selected.has(supply.id)}
                      onCheckedChange={(checked) => select([supply], checked === true)}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium break-words">{supply.name}</p>
                      <p className="text-sm text-emerald-700 dark:text-emerald-400">
                        {costText(supply)}
                      </p>
                    </div>
                    {selected.has(supply.id) && (
                      <Check className="h-4 w-4 text-primary flex-shrink-0" />
                    )}
                  </label>
                ))}
                {/* Scroll indicator for better UX */}
                {shown.length > 5 && (
                  <div className="sticky bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-background via-background/80 to-transparent pointer-events-none flex items-center justify-center [@media(max-height:500px)]:hidden">
                    <span className="text-xs text-muted-foreground/70">↓ {t('scroll_for_more')} ↓</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="sticky bottom-0 gap-2 bg-background pb-6">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t('cancel')}
            </Button>
            <Button
              type="button"
              onClick={handleConfirm}
              disabled={selected.size === 0}
            >
              {t('add_selected', { count: selected.size })}
            </Button>
          </DialogFooter>

          {/* Close button */}
          <DialogPrimitive.Close className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2">
            <X className="h-4 w-4" />
            <span className="sr-only">{tCommon('close')}</span>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}
