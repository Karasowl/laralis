import {
  Users,
  Calendar,
  Receipt,
  Package,
  DollarSign,
  PiggyBank,
  Briefcase,
  Calculator,
  Megaphone,
  MessageCircle,
  Wrench,
  BarChart3,
  Clock,
  ClipboardList,
  Settings
} from 'lucide-react'
import type { Permission } from '@/lib/permissions/types'

export interface NavigationItem {
  href: string
  label: string
  icon: any
  badge?: string | number
  /** What the screen asks for. Without it, the link only led to an "access denied". */
  permission?: Permission
}

export interface NavigationSection {
  title?: string
  items: NavigationItem[]
}

export interface NavigationOptions {
  onboardingCompleted?: boolean
  showDashboard?: boolean
  showFinance?: boolean
  /** Left out while the permissions are not known: then every link is there. */
  can?: (permission: Permission) => boolean
}

export function getNavigationSections(t: any, options: NavigationOptions = {}): NavigationSection[] {
  const baseSections: NavigationSection[] = [
    {
      items: [
        {
          href: '/',
          label: t('navigation.dashboard'),
          icon: BarChart3
        },
        {
          href: '/treatments',
          label: t('navigation.treatments'),
          icon: Calendar,
          permission: 'treatments.view'
        },
        {
          href: '/patients',
          label: t('navigation.patients'),
          icon: Users,
          permission: 'patients.view'
        },
        {
          href: '/inbox',
          label: t('navigation.inbox'),
          icon: MessageCircle,
          permission: 'inbox.view'
        },
        {
          href: '/expenses',
          label: t('navigation.expenses'),
          icon: Receipt,
          permission: 'expenses.view'
        },
        {
          href: '/prescriptions',
          label: t('navigation.prescriptions'),
          icon: ClipboardList,
          permission: 'prescriptions.view'
        }
      ]
    },
    {
      title: t('navigation.operations'),
      items: [
        {
          href: '/services',
          label: t('navigation.services'),
          icon: Briefcase,
          permission: 'services.view'
        },
        {
          href: '/supplies',
          label: t('navigation.supplies'),
          icon: Package,
          permission: 'supplies.view'
        },
        {
          href: '/marketing',
          label: t('navigation.marketing'),
          icon: Megaphone,
          permission: 'campaigns.view'
        }
      ]
    },
    {
      title: t('navigation.finance'),
      items: [
        {
          href: '/equilibrium',
          label: t('navigation.equilibrium'),
          icon: Calculator,
          permission: 'break_even.view'
        }
      ]
    },
    {
      title: t('navigation.yourCosts'),
      items: [
        {
          href: '/time',
          label: t('navigation.time'),
          icon: Clock,
          permission: 'settings.view'
        },
        {
          href: '/assets',
          label: t('navigation.assets'),
          icon: PiggyBank,
          permission: 'assets.view'
        },
        {
          href: '/fixed-costs',
          label: t('navigation.fixed_costs'),
          icon: DollarSign,
          permission: 'fixed_costs.view'
        }
      ]
    },
    {
      items: [
        {
          href: '/settings',
          label: t('navigation.settings'),
          icon: Settings
        }
      ]
    }
  ];

  const showDashboard = options.showDashboard ?? true
  const showFinance = options.showFinance ?? true
  const financeRoutes = new Set(['/expenses', '/equilibrium', '/assets', '/fixed-costs', '/reports'])

  const sectionsWithDashboard = showDashboard
    ? baseSections
    : baseSections
      .map(section => ({
        ...section,
        items: section.items.filter(item => item.href !== '/')
      }))
      .filter(section => section.items.length > 0)

  const canOpen = (item: NavigationItem) =>
    (showFinance || !financeRoutes.has(item.href)) &&
    (!item.permission || !options.can || options.can(item.permission))

  const sections = sectionsWithDashboard
    .map(section => ({ ...section, items: section.items.filter(canOpen) }))
    .filter(section => section.items.length > 0)

  const onboardingCompleted = options.onboardingCompleted ?? true;

  if (!onboardingCompleted) {
    const allowed = new Set(['/setup', '/services', '/supplies', '/assets', '/fixed-costs']);
    const filtered = sections
      .map(section => ({
        ...section,
        items: section.items.filter(item => allowed.has(item.href))
      }))
      .filter(section => section.items.length > 0);

    const setupSection: NavigationSection = {
      items: [
        {
          href: '/setup',
          label: t('navigation.setup'),
          icon: Wrench
        }
      ]
    };

    return [setupSection, ...filtered];
  }

  return sections;
}
