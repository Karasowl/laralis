import type { ReactNode } from 'react'
import { EmptyState } from '@/components/ui/EmptyState'

interface FullPageMessageProps {
  icon: ReactNode
  title: string
  description: string
  action: ReactNode
}

/** For when there is no page to show. */
export function FullPageMessage(props: FullPageMessageProps) {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-background p-4">
      <EmptyState {...props} />
    </main>
  )
}
