'use client'

import { usePathname } from 'next/navigation'
import { AppLayout } from '@/components/layouts/AppLayout'
import { Loading } from '@/components/ui/loading'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { isUnderPath } from '@/lib/utils'

const WITHOUT_FRAME = ['/auth', '/book', '/invite', '/onboarding', '/privacy', '/setup/cancel', '/setup/resume', '/terms']

export default function AppLoading() {
  const pathname = usePathname()

  if (isUnderPath(pathname, WITHOUT_FRAME)) {
    return <Loading fullscreen />
  }

  // The menu and the top bar stay in place while the next page arrives
  return (
    <AppLayout>
      <PageSkeleton />
    </AppLayout>
  )
}
