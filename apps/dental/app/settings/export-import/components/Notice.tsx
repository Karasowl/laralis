import { AlertTriangle, CheckCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

interface NoticeProps {
  kind: 'success' | 'error'
  title: string
  children?: React.ReactNode
}

/** How an export or an import ended. It stays on the screen, unlike a toast. */
export function Notice({ kind, title, children }: NoticeProps) {
  const Icon = kind === 'success' ? CheckCircle : AlertTriangle
  return (
    <div
      role={kind === 'success' ? 'status' : 'alert'}
      className={cn(
        'flex items-start gap-3 rounded-lg border p-4 text-sm',
        kind === 'success'
          ? 'border-green-200 bg-green-50 text-green-900 dark:border-green-800 dark:bg-green-900/20 dark:text-green-200'
          : 'border-destructive/30 bg-destructive/10 text-destructive'
      )}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 space-y-2 break-words">
        <p className="font-medium">{title}</p>
        {children}
      </div>
    </div>
  )
}
