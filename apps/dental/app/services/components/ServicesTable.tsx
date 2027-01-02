'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { DataTable, type Column } from '@/components/ui/DataTable'
import { Badge } from '@/components/ui/badge'
import { createArchiveAction, createDeleteAction, createEditAction, ActionDropdown, type ActionItem } from '@/components/ui/ActionDropdown'
import { SmartFilters, useSmartFilter, type FilterConfig, type FilterValues } from '@/components/ui/smart-filters'
import { useMediaQuery } from '@/hooks/use-media-query'
import { cn } from '@/lib/utils'
import { ArchiveRestore, Briefcase, Clock, Package, Percent, Search, X } from 'lucide-react'
import { withExistingOptions } from './existing-options'
import { matchesSearch } from './matches-search'
import { ServiceCostPopover } from './ServiceCostPopover'
import { ServiceMobileCard } from './ServiceMobileCard'
import { PRICE_COLOR, ProfitText, ServicePricePopover } from './ServicePricePopover'
import { serviceRow, type CategoryOption, type ListedService, type ServiceRow } from './service-row'
import { useCategoryLabeler } from './use-category-labeler'

const NO_CATEGORIES: CategoryOption[] = []

interface ServicesTableProps<T extends ListedService> {
  services: T[]
  loading: boolean
  categories?: CategoryOption[]
  /** Without them the menu leaves out what the role cannot do */
  canEdit?: boolean
  canSetPrices?: boolean
  canDelete?: boolean
  onManageSupplies: (service: T) => void
  onEdit: (service: T) => void
  onDelete: (service: T) => void
  onToggleArchive?: (service: T) => void
  onApplyDiscount: (service: T) => void
}

export function ServicesTable<T extends ListedService>({
  services,
  loading,
  categories = NO_CATEGORIES,
  canEdit = true,
  canSetPrices = true,
  canDelete = true,
  onManageSupplies,
  onEdit,
  onDelete,
  onToggleArchive,
  onApplyDiscount,
}: ServicesTableProps<T>) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const tFields = useTranslations('fields')
  const tFilters = useTranslations('filters')
  const isPhone = useMediaQuery('(max-width: 767px)')
  const [search, setSearch] = useState('')
  const searchBox = useRef<HTMLInputElement>(null)
  const [chosenFilters, setChosenFilters] = useState<FilterValues>({})

  // Each layout has its own box, so what was typed in one cannot stay hiding services in the other
  useEffect(() => setSearch(''), [isPhone])

  const labelOf = useCategoryLabeler(categories)
  const rows = useMemo(
    () => services.map((service) => serviceRow(service, labelOf(service.category) ?? t('no_category'))),
    [services, labelOf, t]
  )

  const filterConfigs = useMemo((): FilterConfig[] => {
    const shownCategories = Array.from(new Set(rows.map((row) => row.category))).sort((a, b) => a.localeCompare(b))
    return [
      {
        key: 'category',
        label: t('filters.category'),
        type: 'multi-select',
        options: shownCategories.map((name) => ({ value: name, label: name })),
      },
      // The price is already in pesos, and the filter writes the $ sign only when it has a multiplier
      { key: 'price', label: t('filters.priceRange'), type: 'number-range', multiplier: 1 },
      { key: 'minutes', label: t('filters.durationRange'), type: 'number-range' },
      {
        key: 'hasDiscount',
        label: t('discount'),
        type: 'select',
        options: [
          { value: 'yes', label: t('filters.hasDiscount') },
          { value: 'no', label: t('discount_types.none') },
        ],
      },
    ]
  }, [rows, t])

  const filterValues = useMemo(() => withExistingOptions(chosenFilters, filterConfigs), [chosenFilters, filterConfigs])
  const filteredRows = useSmartFilter(rows, filterValues, filterConfigs)
  const shownRows = useMemo(
    () => filteredRows.filter((row) => matchesSearch(search, row.service.name, row.category, row.service.family_name)),
    [filteredRows, search]
  )

  const actionsOf = (service: T): ActionItem[] => {
    const edit: ActionItem[] = [
      { label: t('manage_supplies'), icon: <Package className="h-4 w-4" />, onClick: () => onManageSupplies(service) },
      ...(canSetPrices
        ? [{ label: t('apply_discount'), icon: <Percent className="h-4 w-4" />, onClick: () => onApplyDiscount(service) }]
        : []),
      createEditAction(() => onEdit(service), tCommon('edit')),
    ]
    if (onToggleArchive) {
      const toggle = () => onToggleArchive(service)
      edit.push(service.is_active === false
        ? { label: t('restore'), icon: <ArchiveRestore className="h-4 w-4" />, onClick: toggle }
        : createArchiveAction(toggle, t('archive')))
    }
    return [...(canEdit ? edit : []), ...(canDelete ? [createDeleteAction(() => onDelete(service), tCommon('delete'))] : [])]
  }
  const actionsColumn: Column<ServiceRow<T>> = {
    key: 'actions',
    label: tCommon('actions'),
    sortable: false,
    sticky: 'right',
    className: 'w-[60px] lg:px-3',
    render: (_value, { service }) => (
      <div className="-my-1.5 [&>button]:h-11 [&>button]:w-11">
        <ActionDropdown actions={actionsOf(service)} triggerLabel={`${tCommon('actions')}: ${service.name}`} />
      </div>
    ),
  }

  // The side menu leaves room for every column only from xl on. Before that, the cost is in the price breakdown.
  const columns: Column<ServiceRow<T>>[] = [
    {
      key: 'nameOrder',
      label: tFields('name'),
      className: 'min-w-[180px]',
      render: (_value, { service }) => (
        // Without it, one long word pushes the prices of the whole list under the column of the actions
        <div className="[overflow-wrap:anywhere]">
          <div className="font-medium">{service.name}</div>
          {service.family_name && (
            <p className="text-xs text-muted-foreground">{t('family')} · {service.family_name}</p>
          )}
          {service.description && (
            <div className="text-sm text-muted-foreground line-clamp-1" title={service.description}>{service.description}</div>
          )}
        </div>
      ),
    },
    {
      key: 'categoryOrder',
      label: tFields('category'),
      className: 'hidden xl:table-cell min-w-[9rem] lg:px-3 [overflow-wrap:anywhere]',
      render: (_value, { category }) => <Badge variant="outline" className="rounded-2xl">{category}</Badge>,
    },
    {
      key: 'minutes',
      label: tFields('duration'),
      className: 'w-[100px] lg:px-3',
      render: (_value, { minutes }) => (
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-muted-foreground" />
          <span>{t('minutesCount', { count: minutes })}</span>
        </div>
      ),
    },
    {
      key: 'cost',
      label: t('base_cost'),
      className: 'hidden xl:table-cell lg:px-3',
      render: (_value, { figures }) => <ServiceCostPopover figures={figures} />,
    },
    {
      key: 'price',
      label: t('price_label'),
      className: 'min-w-[120px] lg:px-3',
      render: (_value, { figures }) => (
        <>
          <ServicePricePopover figures={figures} />
          {figures.hasPrice && (
            <p className={cn('mt-1 text-xs', figures.status === 'ok' ? 'text-muted-foreground' : PRICE_COLOR[figures.status])}>
              <ProfitText figures={figures} />
            </p>
          )}
        </>
      ),
    },
    {
      key: 'takenOff',
      label: t('discount'),
      className: 'hidden xl:table-cell lg:px-3',
      render: (_value, { figures: { discount } }) =>
        discount ? (
          <Badge variant="secondary" className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 w-fit">
            {discount}
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">{t('discount_types.none')}</span>
        ),
    },
    ...(canEdit || canDelete ? [actionsColumn] : []),
  ]

  // Loading state
  if (loading) {
    return (
      <div role="status" aria-label={tCommon('loading')} className="rounded-xl border bg-card shadow-sm p-12 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 mb-4">
          <div className="w-8 h-8 border-[3px] border-primary border-t-transparent rounded-full animate-spin" />
        </div>
        <div className="animate-pulse space-y-2">
          <div className="h-4 bg-muted rounded-md w-32 mx-auto"></div>
          <div className="h-3 bg-muted rounded-md w-24 mx-auto"></div>
        </div>
      </div>
    )
  }

  // Empty state
  if (services.length === 0) {
    return (
      <div className="rounded-xl border bg-card shadow-sm p-12 text-center">
        <div className="flex flex-col items-center space-y-3">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-muted/50 mb-2">
            <Briefcase className="h-10 w-10 text-muted-foreground" />
          </div>
          <h3 className="font-semibold text-lg text-foreground">{t('no_services')}</h3>
          <p className="text-sm text-muted-foreground max-w-md">
            {t('no_services_description')}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Smart Filters */}
      <SmartFilters
        filters={filterConfigs}
        values={filterValues}
        onChange={setChosenFilters}
      />

      {isPhone ? (
        <>
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={searchBox}
                type="text"
                placeholder={t('search_services')}
                aria-label={t('search_services')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background pl-10 pr-11 text-sm shadow-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/10"
              />
              {search && (
                <button
                  type="button"
                  aria-label={tFilters('clear')}
                  onClick={() => {
                    setSearch('')
                    // This button goes away with the text, and the keyboard would go with it
                    searchBox.current?.focus()
                  }}
                  className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="shrink-0 text-sm text-muted-foreground">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-primary/10 text-blue-700 dark:text-blue-300 font-medium">
                {shownRows.length}
              </span>
            </div>
          </div>

          <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
            {shownRows.length === 0 ? (
              <div className="p-8 text-center space-y-1">
                <p className="text-sm font-medium">{t('no_results')}</p>
                <p className="text-sm text-muted-foreground">{t('no_results_hint')}</p>
              </div>
            ) : (
              shownRows.map((row) => <ServiceMobileCard key={row.id} row={row} actions={actionsOf(row.service)} />)
            )}
          </div>
        </>
      ) : (
        <DataTable
          columns={columns}
          data={shownRows}
          searchPlaceholder={t('search_services')}
          onSearch={setSearch}
          showCount
          countLabel={t('countLabel', { count: shownRows.length })}
          emptyState={{ icon: Briefcase, title: t('no_results'), description: t('no_results_hint') }}
        />
      )}
    </div>
  )
}
