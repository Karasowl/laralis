'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Menu, X } from 'lucide-react'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { cn } from '@/lib/utils'

interface MobileHeaderProps {
  isOpen: boolean
  onToggle: () => void
  logo?: React.ReactNode
  className?: string
}

export function MobileHeader({
  isOpen,
  onToggle,
  logo,
  className
}: MobileHeaderProps) {
  const t = useTranslations('navigation')

  return (
    <header className={cn(
      "no-print lg:hidden fixed top-0 left-0 right-0 z-40 bg-background border-b",
      className
    )}>
      <div className="flex h-16 items-center justify-between gap-[8px] px-[16px]">
        {/* The names give up their room first, so the buttons never leave the screen, also with very large letters */}
        <div className="flex min-w-0 flex-1 items-center overflow-x-clip py-1">{logo}</div>
        <div className="flex flex-shrink-0 items-center gap-1">
          <ThemeToggle />
          <LanguageSwitcher compact={true} />
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggle}
            aria-label={isOpen ? t('closeMenu') : t('openMenu')}
            aria-expanded={isOpen}
          >
            {isOpen ? (
              <X className="h-6 w-6" />
            ) : (
              <Menu className="h-6 w-6" />
            )}
          </Button>
        </div>
      </div>
    </header>
  )
}
