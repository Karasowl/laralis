import { AlertTriangle, Gem, Info, Package, Search, Star, type LucideIcon } from 'lucide-react'
import type { ServiceROI } from '@/app/api/analytics/service-roi/route'
import { MIN_SALES_TO_CLASSIFY } from '@/lib/calc/service-roi'

/** The route compares the services with each other. Losing money does not depend on the others. */
export type ServiceCategory = ServiceROI['category'] | 'losing'

/** One that loses money is said first, no matter how often it is done. With few sales nothing is said. */
export function categoryOf(service: ServiceROI): ServiceCategory {
  if (service.category === 'few_sales') return 'few_sales'
  if (service.avg_profit_per_sale_cents < 0) return service.total_sales >= MIN_SALES_TO_CLASSIFY ? 'losing' : 'few_sales'
  return service.avg_profit_per_sale_cents > 0 ? service.category : 'review'
}

interface CategoryStyle {
  icon: LucideIcon
  badge: string
  border: string
  title: string
}

/** Order of the matrix. The colors keep enough contrast in light and dark. */
export const SERVICE_CATEGORIES: ServiceCategory[] = ['star', 'gem', 'volume', 'review', 'losing', 'few_sales']

export const CATEGORY_STYLES: Record<ServiceCategory, CategoryStyle> = {
  star: {
    icon: Star,
    badge: 'border-transparent bg-yellow-100 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-300',
    border: 'border-yellow-200 dark:border-yellow-900',
    title: 'text-yellow-800 dark:text-yellow-400',
  },
  gem: {
    icon: Gem,
    badge: 'border-transparent bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300',
    border: 'border-purple-200 dark:border-purple-900',
    title: 'text-purple-700 dark:text-purple-400',
  },
  volume: {
    icon: Package,
    badge: 'border-transparent bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
    border: 'border-blue-200 dark:border-blue-900',
    title: 'text-blue-700 dark:text-blue-400',
  },
  review: {
    icon: Search,
    badge: 'border-transparent bg-muted text-foreground',
    border: 'border-border',
    title: 'text-foreground',
  },
  losing: {
    icon: AlertTriangle,
    badge: 'border-transparent bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
    border: 'border-red-200 dark:border-red-900',
    title: 'text-red-700 dark:text-red-400',
  },
  few_sales: {
    icon: Info,
    badge: 'border-transparent bg-muted text-foreground',
    border: 'border-border',
    title: 'text-foreground',
  },
}
