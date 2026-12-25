import type { ReactNode } from 'react'
import { AlertTriangle, Info } from 'lucide-react'
import { cn } from '@/lib/utils'

const CARD_TONES = {
  plain: 'bg-card',
  price: 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400',
  savings: 'bg-primary/10 text-blue-700 dark:text-blue-300',
}

interface PreviewCardProps {
  label: string
  value: string | number
  note?: string
  tone?: keyof typeof CARD_TONES
}

export function PreviewCard({ label, value, note, tone = 'plain' }: PreviewCardProps) {
  return (
    <div className={cn('min-w-0 rounded-lg border p-4', CARD_TONES[tone])}>
      <p className={cn('text-xs mb-1', tone === 'plain' && 'text-muted-foreground')}>{label}</p>
      <p className="text-xl font-bold break-words">{value}</p>
      {note && <p className="text-xs mt-1">{note}</p>}
    </div>
  )
}

const NOTICE_TONES = {
  info: 'bg-primary/10 border-primary/30 text-blue-700 dark:text-blue-300',
  warning: 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200',
  loss: 'bg-destructive/10 dark:bg-destructive/20 border-destructive/30 text-red-700 dark:text-red-300',
}

export function DiscountNotice({ tone, children }: { tone: keyof typeof NOTICE_TONES; children: ReactNode }) {
  const Icon = tone === 'info' ? Info : AlertTriangle
  return (
    <div className={cn('flex gap-3 rounded-lg border p-3 text-sm', NOTICE_TONES[tone])}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 space-y-1">{children}</div>
    </div>
  )
}
