import type { ReactNode } from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'

/** Link inside a sentence. It reads as part of the text and answers to the finger in 44 px. */
export function NoteLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={cn(
        'relative inline-block font-medium text-foreground underline underline-offset-4 after:absolute after:inset-x-0 after:-inset-y-3.5',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
    >
      {children}
    </Link>
  )
}
