import { AlertTriangle, Gem, Info, Package, Star, type LucideIcon } from 'lucide-react'
import type { ServiceROI } from '@/app/api/analytics/service-roi/route'

export type ServiceCategory = ServiceROI['category']

/** One that earns nothing is never worth keeping as it is, no matter how often it is done. */
export function categoryOf(service: ServiceROI): ServiceCategory {
  if (service.category === 'few_sales') return 'few_sales'
  return service.avg_profit_per_sale_cents > 0 ? service.category : 'review'
}

interface CategoryStyle {
  icon: LucideIcon
  badge: string
  border: string
  title: string
}

/** Order of the matrix. The colors keep enough contrast in light and dark. */
export const SERVICE_CATEGORIES: ServiceCategory[] = ['star', 'gem', 'volume', 'review', 'few_sales']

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
