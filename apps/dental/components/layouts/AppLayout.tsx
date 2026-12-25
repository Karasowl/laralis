'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { useTranslations } from 'next-intl'
import { usePathname, useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/contexts/workspace-context'
import { useTheme } from '@/components/providers/theme-provider'
import { usePermissions } from '@/hooks/use-permissions'
import { panelAccess } from '@/components/dashboard/panel/use-panel-access'
import { Sidebar } from './Sidebar'
import { MobileHeader } from './MobileHeader'
import { MobileMenu } from './MobileMenu'
import { UserMenu } from './UserMenu'
import { getNavigationSections } from './NavigationConfig'
import { useMounted, useSidebarCollapsed } from './use-frame-state'
import { Button } from '@/components/ui/button'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { touchArea } from '@/components/ui/touch-area'
import { ContextIndicator } from './ContextIndicator'
import { Sun, Moon, Activity, Settings as SettingsIcon } from 'lucide-react'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { OnboardingListeners } from '@/components/onboarding/OnboardingListeners'
import type { Permission } from '@/lib/permissions/types'

interface AppLayoutProps {
  children: React.ReactNode
}

const financePermissions: Permission[] = [
  'financial_reports.view',
  'expenses.view',
  'fixed_costs.view',
  'assets.view',
  'break_even.view'
]

export function AppLayout({ children }: AppLayoutProps) {
  const t = useT()
  const tProfile = useTranslations('profile')
  const pathname = usePathname()
  const router = useRouter()
  const { workspace, user } = useWorkspace()
  const { can, canAny, loading: permissionsLoading, error: permissionsError } = usePermissions()
  const onboardingCompleted = workspace?.onboarding_completed !== false
  const { theme, setTheme } = useTheme()
  const [sidebarCollapsed, setSidebarCollapsed] = useSidebarCollapsed()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  // The frame travels in the first HTML. What depends on this browser waits for it.
  const mounted = useMounted()

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false)
  }, [pathname])

  // Get navigation sections with translations
  // While the permissions are not known every link is there: each screen checks them on its own
  const permissionsUnknown = permissionsLoading || Boolean(permissionsError)
  const canViewFinance = permissionsUnknown || canAny(financePermissions)
  // Seeing a cost is not enough to open the panel, and it sends back who has nothing to see in it
  const canViewPanel = permissionsUnknown || panelAccess(can).panel
  const navigationSections = getNavigationSections(t, {
    onboardingCompleted,
    showDashboard: canViewPanel,
    showFinance: canViewFinance,
    can: permissionsUnknown ? undefined : can,
  })
  // Everyone enters through the panel. Who does not have it starts on the first screen of their menu, not on a "denied"
  const firstScreen = navigationSections[0]?.items[0]?.href
  const leavesPanel = pathname === '/' && onboardingCompleted && !canViewPanel && Boolean(firstScreen)
  useEffect(() => {
    if (leavesPanel) router.replace(firstScreen)
  }, [leavesPanel, firstScreen, router])

  const footerItems = onboardingCompleted
    ? [{ href: '/settings', label: t('navigation.settings'), icon: SettingsIcon }]
    : []

  // Map user data for UserMenu component
  const userData = user ? {
    name: user.user_metadata?.full_name ||
          `${user.user_metadata?.first_name || ''} ${user.user_metadata?.last_name || ''}`.trim() ||
          tProfile('defaultUser'),
    email: user.email || '',
    avatar: user.user_metadata?.avatar_url
  } : undefined

  const isDark = !mounted || theme === 'dark'
  const homeHref = onboardingCompleted ? '/' : '/setup'

  return (
    <div className="min-h-screen bg-background overflow-x-clip" data-testid="app-shell">
      {/* Mobile Header */}
      <MobileHeader
        isOpen={mobileMenuOpen}
        onToggle={() => setMobileMenuOpen(!mobileMenuOpen)}
        logo={
          <div className="flex min-w-0 items-center gap-3">
            <Link href={homeHref} aria-label="Laralis" className={cn(touchArea, 'flex-shrink-0 rounded-xl')}>
              <div className="flex h-[36px] w-[36px] items-center justify-center rounded-xl bg-gradient-to-tr from-blue-500 to-violet-500 shadow-lg">
                <Activity className="h-[20px] w-[20px] text-white" />
              </div>
            </Link>
            <div className="min-w-0">
              {/* The same link as the picture, so the keyboard only stops once */}
              <Link
                href={homeHref}
                tabIndex={-1}
                aria-hidden="true"
                className="block w-fit font-bold text-base leading-tight text-foreground no-underline"
              >
                Laralis
              </Link>
              <ContextIndicator className="mt-0.5" compact />
            </div>
          </div>
        }
      />

      <MobileMenu
        open={mobileMenuOpen}
        onOpenChange={setMobileMenuOpen}
        sections={navigationSections}
        footerItems={footerItems}
        user={userData}
      />

      {/* Desktop Sidebar */}
      <aside className={cn(
        "hidden lg:flex fixed left-0 top-0 h-full bg-card/50 backdrop-blur-xl border-r border-border shadow-xl transition-all duration-300 z-30",
        sidebarCollapsed ? "w-20" : "w-64"
      )}>
        <Sidebar
          sections={navigationSections}
          footerItems={footerItems}
          isCollapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
          className="w-full"
        />
      </aside>

      {/* Main Content Area */}
      <div className={cn(
        "transition-all duration-300",
        "pt-16 lg:pt-0",
        sidebarCollapsed ? "lg:ml-20" : "lg:ml-64"
      )}>
        {/* Desktop Header Bar */}
        <header
          className="hidden lg:flex h-16 bg-card/50 backdrop-blur-xl border-b items-center justify-between gap-4 px-6"
          data-testid="app-desktop-header"
        >
          <ContextIndicator className="flex-1" />

          <div className="flex flex-shrink-0 items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              aria-label={t('toggle_theme')}
            >
              {isDark ? (
                <Sun className="h-5 w-5" />
              ) : (
                <Moon className="h-5 w-5" />
              )}
            </Button>

            <LanguageSwitcher />

            <UserMenu user={userData} />
          </div>
        </header>

        {/* Page Content. The room below lets the last control scroll clear of the assistant button. */}
        <main className="min-h-[calc(100dvh-4rem)] overflow-x-clip pb-24" data-testid="app-main-content">
          {mounted && !leavesPanel ? children : <PageSkeleton />}
        </main>
      </div>

      {/* Global onboarding listeners to react to autofix events */}
      <OnboardingListeners />
    </div>
  )
}
