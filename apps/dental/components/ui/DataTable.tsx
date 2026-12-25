import * as React from "react";
import { useTranslations } from "next-intl";
import { cn, compareForSort, matchesSearch } from "@/lib/utils";
import { Search, ChevronUp, ChevronDown, ArrowUpDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { isOtherSelection } from "./is-other-selection";

export interface Column<T> {
  key: keyof T | string;
  label: string;
  render?: (value: any, item: T, index: number) => React.ReactNode;
  className?: string;
  sortable?: boolean;
  /** Hide column on tablet (768px-1024px) - use for less important columns */
  hideOnTablet?: boolean;
  /** Hide column on mobile (<768px) - handled via mobileColumns prop instead */
  hideOnMobile?: boolean;
  /** Minimum width for this column (e.g., '120px', '10rem') */
  minWidth?: string;
  /** Keep an important column visible while the desktop table scrolls horizontally */
  sticky?: 'left' | 'right';
}

export interface DataTableProps<T> extends React.HTMLAttributes<HTMLDivElement> {
  data: T[];
  columns: Column<T>[];
  mobileColumns?: Column<T>[]; // optional set for small screens
  emptyMessage?: string;
  loading?: boolean;
  searchPlaceholder?: string;
  onSearch?: (value: string) => void;
  // Local search by key if provided (supports dot notation)
  searchKey?: string;
  emptyState?: {
    icon?: React.ComponentType<{ className?: string }>;
    title?: string;
    description?: string;
  };
  // Show count badge with total records
  showCount?: boolean;
  countLabel?: string; // e.g., "patients", "treatments"
  /** Maximum records mounted per page. Keeps large lists responsive. */
  pageSize?: number;
  /** Controlled pagination for lists already paginated by the server. */
  serverPagination?: {
    pageIndex: number;
    pageCount: number;
    totalCount: number;
    onPageChange: (pageIndex: number) => void;
  };
}

function getValue<T>(item: T, key: keyof T | string): any {
  if (typeof key === 'string' && key.includes('.')) {
    return key.split('.').reduce((obj: any, k) => obj?.[k], item);
  }
  return item[key as keyof T];
}

const PHONE_WIDTH = '(max-width: 767px)';

const isPhoneWidth = () => window.matchMedia?.(PHONE_WIDTH).matches ?? false;

function watchPhoneWidth(onChange: () => void) {
  const media = window.matchMedia?.(PHONE_WIDTH);
  media?.addEventListener?.('change', onChange);
  return () => media?.removeEventListener?.('change', onChange);
}

function DataTable<T extends { id?: string | number }>({
  className,
  data,
  columns: givenColumns,
  mobileColumns,
  emptyMessage,
  loading = false,
  searchPlaceholder,
  searchKey,
  onSearch,
  emptyState,
  showCount = false,
  countLabel,
  pageSize = 50,
  serverPagination,
  ...props
}: DataTableProps<T>) {
  const t = useTranslations('common');
  const topRef = React.useRef<HTMLDivElement>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const [searchValue, setSearchValue] = React.useState("");
  const [pageIndex, setPageIndex] = React.useState(0);
  // Known before the first draw, so a phone never builds the whole table to throw it away.
  // The server does not know it, and there the rows have not arrived yet.
  const isMobile = React.useSyncExternalStore(watchPhoneWidth, isPhoneWidth, () => false);
  const [sortConfig, setSortConfig] = React.useState<{
    key: string;
    direction: 'asc' | 'desc';
  } | null>(null);
  const isServerPaginated = serverPagination !== undefined;

  // In a table wider than the screen, the buttons of each row stay in view
  const columns = React.useMemo(
    () => givenColumns.map((column) =>
      column.key === 'actions' && !column.sticky ? { ...column, sticky: 'right' as const } : column),
    [givenColumns]
  );

  const changeSearch = (value: string) => {
    setSearchValue(value);
    setPageIndex(0);
    onSearch?.(value);
  };

  const handleSort = (key: string) => {
    setPageIndex(0);
    setSortConfig(current => {
      if (!current || current.key !== key) {
        return { key, direction: 'asc' };
      }
      if (current.direction === 'asc') {
        return { key, direction: 'desc' };
      }
      return null;
    });
  };

  // Local filter when searchKey is provided and no external handler
  const filteredData = React.useMemo(() => {
    const dataArray = Array.isArray(data) ? data : [];
    if (!searchKey || !searchValue) return dataArray;
    return dataArray.filter((item) => matchesSearch(getValue(item, searchKey), searchValue));
  }, [data, searchKey, searchValue]);

  // Sort data if sortConfig is set
  const sortedData = React.useMemo(() => {
    const source = Array.isArray(filteredData) ? filteredData : [];
    if (!sortConfig) return source;
    
    return [...source].sort((a, b) =>
      compareForSort(getValue(a, sortConfig.key), getValue(b, sortConfig.key), sortConfig.direction)
    );
  }, [filteredData, sortConfig]);

  // A column drawn from several fields, or the one with the buttons, has nothing to sort by
  const sortableKeys = React.useMemo(() => {
    if (isServerPaginated || !Array.isArray(data)) return new Set<string>();
    return new Set(columns
      .filter((column) => column.sortable !== false && column.label && data.some((item) => {
        const value = getValue(item, column.key);
        return value !== null && value !== undefined && typeof value !== 'object';
      }))
      .map((column) => String(column.key)));
  }, [columns, data, isServerPaginated]);

  // Calculate counts for display
  const localTotalCount = Array.isArray(data) ? data.length : 0;
  const totalCount = serverPagination?.totalCount ?? localTotalCount;
  const filteredCount = serverPagination?.totalCount ?? sortedData.length;
  const isFiltered = searchValue && filteredCount !== totalCount;
  const safePageSize = Math.max(1, pageSize);
  const pageCount = serverPagination?.pageCount
    ?? Math.max(1, Math.ceil(filteredCount / safePageSize));
  const safePageIndex = Math.min(serverPagination?.pageIndex ?? pageIndex, pageCount - 1);
  const pageStart = safePageIndex * safePageSize;
  const visibleData = React.useMemo(
    () => isServerPaginated ? sortedData : sortedData.slice(pageStart, pageStart + safePageSize),
    [sortedData, pageStart, safePageSize, isServerPaginated]
  );

  const lastRows = React.useRef(filteredData);
  React.useEffect(() => {
    const before = lastRows.current;
    lastRows.current = filteredData;
    if (isServerPaginated || pageIndex === 0) return;
    if (before !== filteredData && isOtherSelection(before, filteredData)) setPageIndex(0);
    else if (pageIndex >= pageCount) setPageIndex(pageCount - 1);
  }, [filteredData, pageCount, pageIndex, isServerPaginated]);

  const changePage = (nextPage: number) => {
    if (serverPagination) {
      serverPagination.onPageChange(nextPage);
    } else {
      setPageIndex(nextPage);
    }
    // The buttons are at the end of the list, so a long page would open at its last row
    if ((topRef.current?.getBoundingClientRect().top ?? 0) < 0) topRef.current?.scrollIntoView({ block: 'start' });
  };

  return (
    <div ref={topRef} className="scroll-mt-20 space-y-4">
      {/* Search Bar and Count */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        {/* Search Bar with animation */}
        {(onSearch || searchKey) && (
          <div className="relative group flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary" />
            <input
              ref={searchRef}
              type="text"
              placeholder={searchPlaceholder || t('search')}
              aria-label={searchPlaceholder || t('search')}
              value={searchValue}
              onChange={(e) => changeSearch(e.target.value)}
              className="h-11 w-full rounded-lg border border-input bg-background px-10 py-2.5 text-sm shadow-sm transition-all duration-200 placeholder:text-muted-foreground hover:border-primary/50 focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/10"
            />
            {searchValue && (
              <button
                type="button"
                aria-label={t('clearSearch')}
                onClick={() => {
                  changeSearch("");
                  // The button goes away, and what is typed next would go nowhere
                  searchRef.current?.focus();
                }}
                className="absolute right-0 top-0 flex h-full w-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Record Count Badge */}
        {showCount && !loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground shrink-0">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-primary/10 text-primary font-medium">
              {isFiltered ? (
                <>
                  {filteredCount} / {totalCount}
                </>
              ) : (
                totalCount
              )}
            </span>
            {countLabel && <span>{countLabel}</span>}
          </div>
        )}
      </div>

      {/* Table or Empty State with better design */}
      {loading ? (
        <div className={cn("rounded-xl border bg-card shadow-sm", className)} {...props}>
          <div className="p-12 text-center" role="status">
            <span className="sr-only">{t('loading')}</span>
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 mb-4">
              <div className="w-8 h-8 border-[3px] border-primary border-t-transparent rounded-full animate-spin" />
            </div>
            <div className="animate-pulse space-y-2">
              <div className="h-4 bg-muted rounded-md w-32 mx-auto"></div>
              <div className="h-3 bg-muted rounded-md w-24 mx-auto"></div>
            </div>
          </div>
        </div>
      ) : sortedData.length === 0 ? (
        <div className={cn("rounded-xl border bg-card shadow-sm", className)} {...props}>
          <div className="p-12 text-center">
            {searchValue ? (
              <div className="space-y-2">
                <h3 className="font-semibold text-lg text-foreground">{t('noResults')}</h3>
                <p className="text-sm text-muted-foreground">{t('noResultsHint')}</p>
              </div>
            ) : emptyState ? (
              <div className="flex flex-col items-center space-y-3">
                {emptyState.icon && (
                  <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-muted/50 mb-2">
                    <emptyState.icon className="h-10 w-10 text-muted-foreground" />
                  </div>
                )}
                {emptyState.title && (
                  <h3 className="font-semibold text-lg text-foreground">{emptyState.title}</h3>
                )}
                {emptyState.description && (
                  <p className="text-sm text-muted-foreground max-w-md">
                    {emptyState.description}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{emptyMessage || t('noData')}</p>
            )}
          </div>
        </div>
      ) : (
        <div className={cn("rounded-xl border bg-card shadow-sm overflow-hidden", className)} {...props}>
          {/* Mount only the active responsive layout. Rendering both doubles large lists. */}
          {isMobile ? (
          <div className="divide-y divide-border">
            {visibleData.map((item, visibleIndex) => {
              const rowIndex = pageStart + visibleIndex;
              const cols = mobileColumns && mobileColumns.length > 0
                ? mobileColumns
                : columns.slice(0, Math.min(4, columns.length));

              // Separate actions from regular columns
              const actionCol = cols.find(c => c.key === 'actions');
              const regularCols = cols.filter(c => c.key !== 'actions');

              return (
                <div
                  key={(item as any).id ?? rowIndex}
                  className="p-4 space-y-3 active:bg-muted/50 transition-colors"
                >
                  {/* Regular fields in a structured layout */}
                  <div className="space-y-2">
                    {regularCols.map((column, colIndex) => {
                      const value = getValue(item, column.key);
                      const isFirstCol = colIndex === 0;

                      return (
                        <div
                          key={colIndex}
                          className={cn(
                            "flex items-start justify-between gap-3",
                            isFirstCol && "pb-2 border-b border-border/50"
                          )}
                        >
                          <span className="text-xs text-muted-foreground flex-shrink-0 uppercase tracking-wide pt-0.5">
                            {column.label}
                          </span>
                          <div className={cn(
                            "text-sm text-right min-w-0 flex-1",
                            isFirstCol && "font-medium"
                          )}>
                            {column.render
                              ? column.render(value, item, rowIndex)
                              : String(value ?? "")}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Actions row - separated with border */}
                  {actionCol && (
                    <div className="flex justify-end pt-2 border-t border-border/50">
                      {actionCol.render
                        ? actionCol.render(getValue(item, actionCol.key), item, rowIndex)
                        : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          ) : (
          /* Desktop/tablet table - scrollable on smaller screens */
          <div className="hidden md:block overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
            <table className="w-full min-w-[700px] lg:min-w-0">
              <thead>
                <tr className="border-b bg-gradient-to-r from-muted/30 to-muted/10">
                  {/* Placeholder header cell for hover indicator column to keep alignment */}
                  <th className="w-1 p-0" aria-hidden="true"></th>
                  {columns.map((column, index) => {
                    const isSortable = sortableKeys.has(String(column.key));
                    const isSorted = sortConfig?.key === column.key;
                    const SortIcon = !isSorted ? ArrowUpDown : sortConfig?.direction === 'asc' ? ChevronUp : ChevronDown;

                    return (
                      <th
                        key={index}
                        aria-sort={isSorted ? (sortConfig?.direction === 'asc' ? 'ascending' : 'descending') : undefined}
                        className={cn(
                          "h-11 px-3 lg:px-5 text-left align-middle font-medium text-xs uppercase tracking-wider text-muted-foreground transition-colors whitespace-nowrap",
                          isSortable && "hover:text-foreground hover:bg-muted/30",
                          // Hide on tablet (md) but show on large (lg) screens
                          column.hideOnTablet && "hidden lg:table-cell",
                          column.sticky === 'right' && "sticky right-0 z-30 bg-muted shadow-[-8px_0_12px_-12px_hsl(var(--foreground))]",
                          column.sticky === 'left' && "sticky left-0 z-30 bg-muted shadow-[8px_0_12px_-12px_hsl(var(--foreground))]",
                          column.className
                        )}
                        style={column.minWidth ? { minWidth: column.minWidth } : undefined}
                      >
                        {isSortable ? (
                          <button
                            type="button"
                            onClick={() => handleSort(column.key as string)}
                            className="inline-flex h-11 items-center gap-1 font-medium uppercase tracking-wider"
                          >
                            {column.label}
                            <SortIcon className={cn("h-3 w-3", isSorted ? "text-primary" : "text-muted-foreground/50")} />
                          </button>
                        ) : (
                          column.label
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visibleData.map((item, visibleIndex) => {
                  const rowIndex = pageStart + visibleIndex;
                  return (
                  <tr
                    key={item.id || rowIndex}
                    className={cn(
                      "border-b transition-colors duration-200",
                      "hover:bg-gradient-to-r hover:from-primary/5 hover:to-transparent",
                      "group relative"
                    )}
                  >
                    {/* Hover indicator */}
                    <td className="w-1 p-0 relative">
                      <div
                        className={cn(
                          "absolute left-0 top-0 bottom-0 w-1 bg-primary transition-all duration-200",
                          "opacity-0 group-hover:opacity-100"
                        )}
                      />
                    </td>
                    {columns.map((column, colIndex) => {
                      const value = getValue(item, column.key);
                      return (
                        <td
                          key={colIndex}
                          className={cn(
                            "px-3 lg:px-5 py-3 lg:py-4 align-middle transition-colors text-sm",
                            "group-hover:text-foreground",
                            // Hide on tablet (md) but show on large (lg) screens
                            column.hideOnTablet && "hidden lg:table-cell",
                            column.sticky === 'right' && "sticky right-0 z-20 bg-card group-hover:bg-muted shadow-[-8px_0_12px_-12px_hsl(var(--foreground))]",
                            column.sticky === 'left' && "sticky left-0 z-20 bg-card group-hover:bg-muted shadow-[8px_0_12px_-12px_hsl(var(--foreground))]",
                            column.className
                          )}
                          style={column.minWidth ? { minWidth: column.minWidth } : undefined}
                        >
                          <div>
                            {column.render
                              ? column.render(value, item, rowIndex)
                              : String(value ?? "")}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}

          {pageCount > 1 && (
            <div
              className="flex items-center justify-between gap-3 border-t py-3 pl-4 pr-24 text-sm text-muted-foreground sm:pr-4"
              data-testid="data-table-pagination"
            >
              <span>
                {pageStart + 1}-{Math.min(pageStart + safePageSize, filteredCount)} / {filteredCount}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={t('previousPage')}
                  className="inline-flex h-11 w-11 items-center sm:h-8 sm:w-8 justify-center rounded-md border bg-background transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={safePageIndex === 0}
                  onClick={() => changePage(Math.max(0, safePageIndex - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-12 text-center text-foreground">
                  {safePageIndex + 1} / {pageCount}
                </span>
                <button
                  type="button"
                  aria-label={t('nextPage')}
                  className="inline-flex h-11 w-11 items-center sm:h-8 sm:w-8 justify-center rounded-md border bg-background transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={safePageIndex >= pageCount - 1}
                  onClick={() => changePage(Math.min(pageCount - 1, safePageIndex + 1))}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

DataTable.displayName = "DataTable";

export { DataTable };
