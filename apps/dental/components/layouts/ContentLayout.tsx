'use client'

import { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { ThemeToggle } from '@/components/ui/theme-toggle'

interface ContentLayoutProps {
  children: ReactNode
}

export function ContentLayout({ children }: ContentLayoutProps) {
  const t = useTranslations('auth.layout')

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 relative overflow-hidden">
      {/* Animated mesh gradient background */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-white via-gray-50 to-white dark:from-gray-900 dark:via-gray-900 dark:to-gray-900" />

        {/* Grid pattern. It stays still: this page is for reading, and moving it kept a phone busy all the time */}
        <svg className="absolute inset-0 h-full w-full" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <defs>
            <pattern id="grid-content" width="60" height="60" patternUnits="userSpaceOnUse">
              <path
                d="M 60 0 L 0 0 0 60"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.5"
                className="text-gray-200 dark:text-gray-800"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid-content)" />
        </svg>
      </div>

      {/* Main content - wider for content pages */}
      <main className="relative z-10 min-h-screen pb-8 pt-20">
        <div className="container mx-auto px-4 max-w-6xl">
          {children}
        </div>
      </main>

      {/* Theme and language controls - top right, above the text and not over it while reading */}
      <div className="absolute right-4 top-4 z-20">
        <div className="flex items-center gap-2 bg-white/80 dark:bg-gray-800/80 backdrop-blur-xl rounded-full px-3 py-1.5 border border-gray-200/50 dark:border-gray-700/50 shadow-lg">
          <LanguageSwitcher compact />
          <div className="w-px h-6 bg-gray-300 dark:bg-gray-600" />
          <ThemeToggle />
        </div>
      </div>

      {/* Footer */}
      <div className="relative z-10 pb-6">
        <div className="text-center">
          <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
            © {new Date().getFullYear()} Laralis. {t('allRightsReserved')}
          </p>
        </div>
      </div>
    </div>
  )
}
