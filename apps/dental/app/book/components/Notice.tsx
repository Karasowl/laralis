import { AlertCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Something went wrong and the person has to know now. Readers say it as soon as it appears */
export function Notice({ children, className }: { children: string; className?: string }) {
  return (
    <p
      role="alert"
      className={cn(
        'flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800',
        'dark:border-red-900 dark:bg-red-950/40 dark:text-red-200',
        className
      )}
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  )
}
