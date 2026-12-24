'use client'

import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { ChevronLeft } from 'lucide-react'
import { LucideIcon } from 'lucide-react'
import { VersionBadge } from '@/components/ui/VersionBadge'

export interface SidebarItem {
  href: string
  label: string
  icon: LucideIcon
  badge?: string | number
}

export interface SidebarSection {
  title?: string
  items: SidebarItem[]
}

interface SidebarProps {
  sections: SidebarSection[]
  footerItems?: SidebarItem[]
  isCollapsed: boolean
  onToggleCollapse: () => void
  /** Name of the button on top, when it does something other than collapsing. */
  toggleLabel?: string
  /** What the top bar offers on a laptop and a phone has no room for. */
  account?: React.ReactNode
  className?: string
}

// On a phone held sideways the menu scrolls as a whole: its fixed parts alone would fill the screen
const shortScreen = '[@media(max-height:35em)]:flex-none [@media(max-height:35em)]:overflow-visible'

export function Sidebar({
  sections,
  footerItems,
  isCollapsed,
  onToggleCollapse,
  toggleLabel,
  account,
  className
}: SidebarProps) {
  const pathname = usePathname()
  const t = useTranslations('navigation')
  const tRoot = useT()

  const isItemActive = (href: string) => {
    if (href === '/') return pathname === '/'
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  const renderItem = (item: SidebarItem) => {
    const isActive = isItemActive(item.href)
    const Icon = item.icon

    const link = (
      <Link
        key={item.href}
        href={item.href}
        aria-current={isActive ? 'page' : undefined}
        aria-label={isCollapsed ? item.label : undefined}
        className={cn(
          "flex min-h-11 items-center gap-3 px-3 py-2 rounded-lg transition-colors lg:min-h-0",
          isActive
            ? "bg-primary text-primary-foreground"
            : "hover:bg-muted text-muted-foreground hover:text-foreground",
          isCollapsed && "justify-center"
        )}
      >
        <Icon className="h-5 w-5 flex-shrink-0" />

        {!isCollapsed && (
          <>
            <span className="flex-1">{item.label}</span>
            {item.badge && (
              <span className="ml-auto flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs">
                {item.badge}
              </span>
            )}
          </>
        )}
      </Link>
    )

    if (!isCollapsed) return link

    return (
      <Tooltip key={item.href}>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right">
          {item.label}
          {item.badge && <span>{` (${item.badge})`}</span>}
        </TooltipContent>
      </Tooltip>
    )
  }

  return (
    <TooltipProvider delayDuration={200}>
      <div className={cn(
        "bg-card border-r transition-all duration-300 flex flex-col h-full overflow-y-auto overscroll-contain",
        isCollapsed ? "w-16" : "w-64",
        className
      )}>
        {/* Collapse Button */}
        <div className="flex p-4 border-b flex-shrink-0">
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleCollapse}
            className={isCollapsed ? "mx-auto" : "ml-auto"}
            aria-label={toggleLabel || (isCollapsed ? tRoot('expand_sidebar') : tRoot('collapse_sidebar'))}
          >
            <ChevronLeft className={cn(
              "h-4 w-4 transition-transform",
              isCollapsed && "rotate-180"
            )} />
          </Button>
        </div>

        {/* Navigation */}
        <nav
          aria-label={t('menu')}
          // With very large letters the list keeps a useful height and the whole menu scrolls
          className={cn("min-h-[16rem] flex-1 overflow-y-auto overscroll-contain scrollbar-thin", shortScreen)}
        >
          <div className="p-4 space-y-6 pb-8">
            {sections.map((section, sectionIndex) => (
              <div key={sectionIndex} className="space-y-1.5 sm:space-y-1">
                {section.title && !isCollapsed && (
                  <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                    {section.title}
                  </h2>
                )}

                {section.items.map(renderItem)}
              </div>
            ))}
          </div>
        </nav>

        {footerItems && footerItems.length > 0 && (
          <div className="border-t p-3 flex-shrink-0">
            <div className="space-y-1.5 sm:space-y-1">
              {footerItems.map(renderItem)}
            </div>
          </div>
        )}

        {account && <div className="border-t p-3 flex-shrink-0">{account}</div>}

        {/* Version Badge - Footer */}
        <div className={cn("mt-auto border-t py-3 flex-shrink-0", isCollapsed ? "flex justify-center px-0" : "px-3")}>
          <VersionBadge />
        </div>
      </div>
    </TooltipProvider>
  )
}
