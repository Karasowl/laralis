'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { DataTable, type Column } from '@/components/ui/DataTable'
import { Badge } from '@/components/ui/badge'
import { createDeleteAction, createEditAction, ActionDropdown, type ActionItem } from '@/components/ui/ActionDropdown'
import { SmartFilters, useSmartFilter, type FilterConfig, type FilterValues } from '@/components/ui/smart-filters'
import { useMediaQuery } from '@/hooks/use-media-query'
import { Briefcase, Clock, Package, Percent, Search } from 'lucide-react'
import { ServiceCostPopover } from './ServiceCostPopover'
import { ServiceMobileCard } from './ServiceMobileCard'
import { ServicePricePopover } from './ServicePricePopover'
import { priceFigures, type ListedService } from './service-row'

interface CategoryOption {
  id?: string
  code?: string
  name?: string
  display_name?: string
}

interface ServicesTableProps<T extends ListedService> {
  services: T[]
  loading: boolean
  categories?: CategoryOption[]
  /** Without them the menu leaves out what the role cannot do */
  canEdit?: boolean
  canDelete?: boolean
  /** Not read any more, each service brings its own cost */
  fixedCostPerMinuteCents?: number
  onManageSupplies: (service: T) => void
  onEdit: (service: T) => void
  onDelete: (service: T) => void
  onApplyDiscount: (service: T) => void
}

function getCategoryLabel(service: ListedService, categoryLookup: Map<string, string>, fallback: string): string {
  const raw = service.category?.trim()
  if (!raw) return fallback
  const looksLikeId = /^[0-9a-f-]{10,}$/.test(raw)
  return categoryLookup.get(raw) ?? (looksLikeId ? fallback : raw)
}

export function ServicesTable<T extends ListedService>({
  services,
  loading,
  categories = [],
  canEdit = true,
  canDelete = true,
  onManageSupplies,
  onEdit,
  onDelete,
  onApplyDiscount,
}: ServicesTableProps<T>) {
  const t = useTranslations('services')
  const tCommon = useTranslations('common')
  const tFields = useTranslations('fields')
  const isPhone = useMediaQuery('(max-width: 767px)')
  const [searchValue, setSearchValue] = useState('')
  const [filterValues, setFilterValues] = useState<FilterValues>({})

  const categoryLookup = useMemo(() => {
    const map = new Map<string, string>()
    categories.forEach(cat => {
      const key = (cat.id || cat.code || cat.name || '').trim()
      if (!key) return
      const label = cat.display_name || cat.name || cat.code || key
      map.set(key, label)
    })
    return map
  }, [categories])

  // Get unique categories for filter options
  const categoryOptions = useMemo(() => {
    const categorySet = new Set<string>()
    ;(services || []).forEach((s) => {
      if (s.category) categorySet.add(s.category)
    })
    return Array.from(categorySet).map(cat => {
      const label = categoryLookup.get(cat) || cat
      return { value: cat, label }
    })
  }, [services, categoryLookup])

  // Filter configuration
  const filterConfigs: FilterConfig[] = useMemo(() => [
    {
      key: 'category',
      label: t('filters.category'),
      type: 'multi-select',
      options: categoryOptions
    },
    {
      key: 'price_cents',
      label: t('filters.priceRange'),
      type: 'number-range',
      multiplier: 100 // User inputs pesos, data is in cents
    },
    {
      key: 'est_minutes',
      label: t('filters.durationRange'),
      type: 'number-range'
    },
    {
      key: 'has_discount',
      label: t('filters.hasDiscount'),
      type: 'select',
      options: [
        { value: 'yes', label: tCommon('yes') },
        { value: 'no', label: tCommon('no') }
      ]
    }
  ], [categoryOptions, t, tCommon])

  // Standard filters (category, price, duration)
  const standardFilterConfigs = useMemo(() =>
    filterConfigs.filter(f => f.key !== 'has_discount'),
    [filterConfigs]
  )

  // Apply standard filters using useSmartFilter
  const standardFiltered = useSmartFilter(services || [], filterValues, standardFilterConfigs)

  // Apply custom has_discount filter
  const smartFiltered = useMemo(() => {
    const discountFilter = filterValues.has_discount
    if (!discountFilter || discountFilter === '') return standardFiltered

    return standardFiltered.filter((service) => {
      const hasDiscount = service.discount_type && service.discount_type !== 'none'
      return discountFilter === 'yes' ? hasDiscount : !hasDiscount
    })
  }, [standardFiltered, filterValues.has_discount])

  // Filter services for mobile search (combines smart filters + search)
  const filteredServices = useMemo(() => {
    if (!searchValue) return smartFiltered
    const query = searchValue.toLowerCase()
    return smartFiltered.filter((service) =>
      service.name?.toLowerCase().includes(query) ||
      getCategoryLabel(service, categoryLookup, '').toLowerCase().includes(query)
    )
  }, [smartFiltered, searchValue, categoryLookup])

  const actionsOf = (service: T): ActionItem[] => {
    const edit = [
      { label: t('manage_supplies'), icon: <Package className="h-4 w-4" />, onClick: () => onManageSupplies(service) },
      { label: t('apply_discount'), icon: <Percent className="h-4 w-4" />, onClick: () => onApplyDiscount(service) },
      createEditAction(() => onEdit(service), tCommon('edit')),
    ]
    return [...(canEdit ? edit : []), ...(canDelete ? [createDeleteAction(() => onDelete(service), tCommon('delete'))] : [])]
  }
  const actionsColumn: Column<T> = {
    key: 'actions',
    label: tCommon('actions'),
    sortable: false,
    sticky: 'right',
    className: 'w-[60px] lg:px-3',
    render: (_value, service) => (
      <ActionDropdown actions={actionsOf(service)} triggerLabel={`${tCommon('actions')}: ${service.name}`} />
    ),
  }

  // The side menu leaves room for every column only from xl on. Before that, the cost is in the price breakdown.
  const columns: Column<T>[] = [
    {
      key: 'name',
      label: tFields('name'),
      className: 'min-w-[180px]',
      render: (_value, service) => (
        <div>
          <div className="font-medium">{service.name}</div>
          {service.description && (
            <div className="text-sm text-muted-foreground line-clamp-1">{service.description}</div>
          )}
        </div>
      ),
    },
    {
      key: 'category',
      label: tFields('category'),
      className: 'hidden xl:table-cell lg:px-3',
      render: (_value, service) => (
        <Badge variant="outline">{getCategoryLabel(service, categoryLookup, t('no_category'))}</Badge>
      ),
    },
    {
      key: 'est_minutes',
      label: tFields('duration'),
      className: 'w-[100px] lg:px-3',
      render: (_value, service) => (
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-muted-foreground" />
          <span>{priceFigures(service).minutes} {tCommon('minutes')}</span>
        </div>
      ),
    },
    {
      key: 'total_cost_cents',
      label: t('base_cost'),
      className: 'hidden xl:table-cell lg:px-3',
      render: (_value, service) => <ServiceCostPopover figures={priceFigures(service)} />,
    },
    {
      key: 'price_cents',
      label: t('price_with_margin'),
      className: 'min-w-[120px]',
      render: (_value, service) => <ServicePricePopover figures={priceFigures(service)} />,
    },
    {
      key: 'discount_value',
      label: t('discount'),
      className: 'hidden xl:table-cell lg:px-3',
      render: (_value, service) => {
        const { discount } = priceFigures(service)
        if (!discount) return <span className="text-xs text-muted-foreground">{t('discount_types.none')}</span>
        return (
          <Badge variant="secondary" className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 w-fit">
            {discount}
          </Badge>
        )
      },
    },
    ...(canEdit || canDelete ? [actionsColumn] : []),
  ]

  // Loading state
  if (loading) {
    return (
      <div className="rounded-xl border bg-card shadow-sm p-12 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 mb-4">
          <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
        <div className="animate-pulse space-y-2">
          <div className="h-4 bg-muted rounded-md w-32 mx-auto"></div>
          <div className="h-3 bg-muted rounded-md w-24 mx-auto"></div>
        </div>
      </div>
    )
  }

  // Empty state
  if (!services || services.length === 0) {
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
        onChange={setFilterValues}
      />

      {isPhone ? (
        <>
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder={t('search_services')}
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-10 py-2.5 text-sm shadow-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/10"
              />
              {searchValue && (
                <button
                  onClick={() => setSearchValue('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
            <div className="shrink-0 text-sm text-muted-foreground">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-primary/10 text-primary font-medium">
                {filteredServices.length}
              </span>
            </div>
          </div>

          <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
            {filteredServices.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-muted-foreground">{t('no_results')}</p>
              </div>
            ) : (
              filteredServices.map((service) => (
                <ServiceMobileCard
                  key={service.id}
                  service={service}
                  categoryLabel={getCategoryLabel(service, categoryLookup, t('no_category'))}
                  actions={actionsOf(service)}
                />
              ))
            )}
          </div>
        </>
      ) : (
        <DataTable
          columns={columns}
          data={filteredServices}
          loading={loading}
          searchPlaceholder={t('search_services')}
          searchKey="name"
          showCount={true}
          countLabel={t('title').toLowerCase()}
          emptyState={{
            icon: Briefcase,
            title: t('no_services'),
            description: t('no_services_description')
          }}
        />
      )}
    </div>
  )
}
